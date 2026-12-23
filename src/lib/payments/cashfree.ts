import { dispatchPurchaseConfirmationEmail } from "@/lib/mail/purchase-confirmation";
import { constantTimeEqual } from "@/lib/security/crypto-edge";
import { runBackgroundTask } from "@/lib/security/runtime-bg";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type CashfreeEnv = "sandbox" | "production";

export interface CashfreeConfig {
  appId: string;
  secretKey: string;
  env: CashfreeEnv;
  apiBaseUrl: string;
  apiVersion: string;
}

const DEFAULT_API_VERSION = "2023-08-01";
const SUPPORTED_API_VERSIONS = new Set([
  "2021-05-21",
  "2022-01-01",
  "2022-09-01",
  "2023-08-01",
  "2025-01-01",
  "2026-01-01",
  "2026-10-01",
  "2027-01-01",
]);
const WEBHOOK_MAX_AGE_SECONDS = 300; // 5-minute replay window

export function getCashfreeConfig(): CashfreeConfig | null {
  const appId = process.env.CASHFREE_APP_ID?.trim();
  const secretKey = process.env.CASHFREE_SECRET_KEY?.trim();
  if (!appId || !secretKey) return null;

  const rawEnv = process.env.CASHFREE_ENV?.trim().toLowerCase();
  const env: CashfreeEnv = rawEnv === "production" ? "production" : "sandbox";
  const apiBaseUrl =
    env === "production"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";
  const rawVersion = process.env.CASHFREE_API_VERSION?.trim();
  const apiVersion =
    rawVersion && SUPPORTED_API_VERSIONS.has(rawVersion)
      ? rawVersion
      : DEFAULT_API_VERSION;

  return { appId, secretKey, env, apiBaseUrl, apiVersion };
}

export function getCashfreeWebhookSecret(config: CashfreeConfig): string {
  return process.env.CASHFREE_WEBHOOK_SECRET?.trim() || config.secretKey;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Computes Cashfree's Base64-encoded HMAC-SHA256 webhook signature over
 * `timestamp + rawBody` using Web Crypto (Edge/Cloudflare Workers safe).
 */
export async function computeCashfreeWebhookSignature(params: {
  rawBody: string;
  timestamp: string;
  secretKey: string;
}): Promise<string> {
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(params.secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signedPayload = `${params.timestamp}${params.rawBody}`;
  const digest = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(signedPayload)
  );
  return bytesToBase64(new Uint8Array(digest));
}

/**
 * Verifies Cashfree webhook headers (`x-webhook-timestamp` & `x-webhook-signature`)
 * with constant-time comparison and a ±5 minute replay protection window.
 */
export async function verifyCashfreeWebhookSignature(params: {
  rawBody: string;
  timestamp: string | null | undefined;
  signature: string | null | undefined;
  secretKey: string;
  nowMs?: number;
}): Promise<{ valid: boolean; reason?: string }> {
  const timestamp = params.timestamp?.trim();
  const signature = params.signature?.trim();
  if (!timestamp || !signature || !params.secretKey) {
    return { valid: false, reason: "Missing webhook signature headers." };
  }

  // Cashfree sends x-webhook-timestamp in unix milliseconds (or seconds in older setups)
  const parsedTs = Number(timestamp);
  if (!Number.isFinite(parsedTs) || parsedTs <= 0) {
    return { valid: false, reason: "Invalid webhook timestamp." };
  }
  const tsMs = parsedTs < 1e12 ? parsedTs * 1000 : parsedTs;
  const nowMs = params.nowMs ?? Date.now();
  if (Math.abs(nowMs - tsMs) > WEBHOOK_MAX_AGE_SECONDS * 1000) {
    return { valid: false, reason: "Webhook timestamp outside replay window." };
  }

  const expected = await computeCashfreeWebhookSignature({
    rawBody: params.rawBody,
    timestamp,
    secretKey: params.secretKey,
  });

  if (!constantTimeEqual(signature, expected)) {
    return { valid: false, reason: "Webhook signature mismatch." };
  }

  return { valid: true };
}

function normalizeCustomerPhone(rawPhone: string | null | undefined): string {
  const digits = (rawPhone ?? "").replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  // Cashfree requires a 10-digit customer_phone; fallback only for accounts without phone on file
  return "9999999999";
}

export interface CreateCashfreeOrderResult {
  ok: true;
  providerOrderId: string;
  paymentSessionId: string;
}

export async function createCashfreeOrder(params: {
  config: CashfreeConfig;
  merchantOrderId: string;
  amountPaise: number;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  returnUrl: string;
  notifyUrl: string | null;
  orderNote: string;
}): Promise<CreateCashfreeOrderResult | { ok: false; error: string }> {
  const { config } = params;
  const orderAmountInr = Number((params.amountPaise / 100).toFixed(2));

  const orderMeta: Record<string, string> = {
    return_url: params.returnUrl,
  };
  // Only attach notify_url when running on a public HTTPS origin (Cashfree rejects localhost webhooks)
  if (params.notifyUrl && params.notifyUrl.startsWith("https://")) {
    orderMeta.notify_url = params.notifyUrl;
  }

  try {
    const res = await fetch(`${config.apiBaseUrl}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-version": config.apiVersion,
        "x-client-id": config.appId,
        "x-client-secret": config.secretKey,
      },
      body: JSON.stringify({
        order_id: params.merchantOrderId,
        order_amount: orderAmountInr,
        order_currency: "INR",
        customer_details: {
          customer_id: params.customerId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48),
          customer_name: params.customerName.slice(0, 96),
          customer_email: params.customerEmail,
          customer_phone: normalizeCustomerPhone(params.customerPhone),
        },
        order_meta: orderMeta,
        order_note: params.orderNote.slice(0, 180),
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      cf_order_id?: string | number;
      payment_session_id?: string;
      message?: string;
    } | null;

    if (!res.ok || !data?.payment_session_id) {
      return {
        ok: false,
        error:
          data?.message ||
          "Could not initialize Cashfree payment order. Please try again.",
      };
    }

    return {
      ok: true,
      providerOrderId: String(data.cf_order_id ?? params.merchantOrderId),
      paymentSessionId: data.payment_session_id,
    };
  } catch {
    return {
      ok: false,
      error: "Unable to reach Cashfree payment gateway. Please try again.",
    };
  }
}

export interface VerifiedCashfreeOrderState {
  ok: true;
  orderStatus: "PAID" | "ACTIVE" | "EXPIRED" | "TERMINATED" | "UNKNOWN";
  verifiedAmountPaise: number | null;
  verifiedCurrency: string | null;
  providerPaymentId: string | null;
  paymentMethod: string | null;
}

export interface CashfreePaymentEntry {
  cf_payment_id?: string | number;
  payment_status?: string;
  payment_amount?: number;
  payment_currency?: string;
  payment_group?: string;
  payment_method?: {
    upi?: Record<string, unknown>;
    card?: { card_type?: string; card_network?: string };
    netbanking?: Record<string, unknown>;
    app?: Record<string, unknown>;
    wallet?: Record<string, unknown>;
    emi?: Record<string, unknown>;
    cardless_emi?: Record<string, unknown>;
    paylater?: Record<string, unknown>;
  };
}

export function formatCashfreePaymentMethod(
  entry: CashfreePaymentEntry | null | undefined
): string | null {
  if (!entry) return null;
  const group = String(entry.payment_group ?? "").trim().toLowerCase();
  const method = entry.payment_method;

  if (group === "upi_credit_card") return "UPI (RuPay Credit)";
  if (group === "upi" || method?.upi) return "UPI";
  if (group === "credit_card") return "Credit Card";
  if (group === "debit_card") return "Debit Card";
  if (group === "prepaid_card") return "Prepaid Card";
  if (group === "credit_card_emi" || group === "debit_card_emi" || group === "cardless_emi" || group === "emi" || method?.emi || method?.cardless_emi) {
    return "EMI";
  }
  if (group === "card" || method?.card) {
    const cardType = String(method?.card?.card_type ?? "").toLowerCase();
    if (cardType.includes("credit")) return "Credit Card";
    if (cardType.includes("debit")) return "Debit Card";
    return "Card";
  }
  if (group === "net_banking" || group === "netbanking" || method?.netbanking) {
    return "Net Banking";
  }
  if (group === "wallet" || group === "app" || method?.app || method?.wallet) {
    return "Wallet";
  }
  if (group === "pay_later" || group === "paylater" || method?.paylater) {
    return "Pay Later";
  }
  if (group === "bank_transfer") return "Bank Transfer";
  if (group) {
    return group
      .split("_")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
      .slice(0, 48);
  }
  return null;
}

/**
 * Read-only lookup of the actual payment instrument (UPI, Card, Net Banking, etc.)
 * from Cashfree for an already-paid order. Returns null cleanly on timeout/error.
 */
export async function fetchCashfreePaymentMethod(
  merchantOrderId: string
): Promise<string | null> {
  const config = getCashfreeConfig();
  if (!config || !merchantOrderId) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const res = await fetch(
      `${config.apiBaseUrl}/orders/${encodeURIComponent(merchantOrderId)}/payments`,
      {
        method: "GET",
        headers: {
          "x-api-version": config.apiVersion,
          "x-client-id": config.appId,
          "x-client-secret": config.secretKey,
        },
        cache: "no-store",
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const entries = (await res.json().catch(() => [])) as CashfreePaymentEntry[];
    if (!Array.isArray(entries)) return null;

    const successEntry =
      entries.find(
        (p) => String(p.payment_status ?? "").toUpperCase() === "SUCCESS"
      ) ?? entries[0];
    return successEntry ? formatCashfreePaymentMethod(successEntry) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches authoritative order and payment status directly from Cashfree's servers.
 */
export async function fetchCashfreeOrderStatus(params: {
  config: CashfreeConfig;
  merchantOrderId: string;
}): Promise<VerifiedCashfreeOrderState | { ok: false; error: string }> {
  const { config, merchantOrderId } = params;
  const headers = {
    "x-api-version": config.apiVersion,
    "x-client-id": config.appId,
    "x-client-secret": config.secretKey,
  };

  try {
    const orderRes = await fetch(
      `${config.apiBaseUrl}/orders/${encodeURIComponent(merchantOrderId)}`,
      { method: "GET", headers, cache: "no-store" }
    );

    if (!orderRes.ok) {
      return { ok: false, error: "Could not verify order with Cashfree." };
    }

    const orderData = (await orderRes.json()) as {
      order_status?: string;
      order_amount?: number;
      order_currency?: string;
    };

    const rawStatus = String(orderData.order_status ?? "").toUpperCase();
    const orderStatus =
      rawStatus === "PAID" ||
      rawStatus === "ACTIVE" ||
      rawStatus === "EXPIRED" ||
      rawStatus === "TERMINATED"
        ? rawStatus
        : "UNKNOWN";

    let providerPaymentId: string | null = null;
    let paymentMethod: string | null = null;
    let verifiedAmountPaise =
      typeof orderData.order_amount === "number" &&
      Number.isFinite(orderData.order_amount)
        ? Math.round(orderData.order_amount * 100)
        : null;
    let verifiedCurrency =
      typeof orderData.order_currency === "string"
        ? orderData.order_currency.toUpperCase()
        : null;

    if (orderStatus === "PAID") {
      const paymentsRes = await fetch(
        `${config.apiBaseUrl}/orders/${encodeURIComponent(merchantOrderId)}/payments`,
        { method: "GET", headers, cache: "no-store" }
      );
      if (paymentsRes.ok) {
        const payments = (await paymentsRes
          .json()
          .catch(() => [])) as CashfreePaymentEntry[];
        const successPayment = Array.isArray(payments)
          ? payments.find(
              (p) => String(p.payment_status ?? "").toUpperCase() === "SUCCESS"
            )
          : null;
        if (successPayment) {
          providerPaymentId = successPayment.cf_payment_id
            ? String(successPayment.cf_payment_id)
            : null;
          paymentMethod = formatCashfreePaymentMethod(successPayment);
          if (
            typeof successPayment.payment_amount === "number" &&
            Number.isFinite(successPayment.payment_amount)
          ) {
            verifiedAmountPaise = Math.round(
              successPayment.payment_amount * 100
            );
          }
          if (typeof successPayment.payment_currency === "string") {
            verifiedCurrency = successPayment.payment_currency.toUpperCase();
          }
        }
      }
    }

    return {
      ok: true,
      orderStatus,
      verifiedAmountPaise,
      verifiedCurrency,
      providerPaymentId,
      paymentMethod,
    };
  } catch {
    return {
      ok: false,
      error: "Unable to verify payment status right now. Please retry shortly.",
    };
  }
}

export interface FulfillmentRpcResult {
  ok: boolean;
  already_fulfilled?: boolean;
  reason?: string;
  plan_code?: string;
  semester_numbers?: number[];
}

/**
 * Atomically marks a verified `payment_orders` row as `paid` and unlocks the
 * scoped row in `public.user_entitlements` via Postgres `fulfill_payment_order`.
 */
export async function fulfillVerifiedPaymentOrder(params: {
  merchantOrderId: string;
  providerPaymentId: string | null;
  verifiedAmountPaise: number;
  verifiedCurrency: string;
  expectedProviderEnv: CashfreeEnv;
  paymentMethod?: string | null;
}): Promise<FulfillmentRpcResult> {
  const cleanPaymentId = params.providerPaymentId?.trim() ?? "";
  if (!cleanPaymentId) {
    return { ok: false, reason: "missing_payment_id" };
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return { ok: false, reason: "service_unavailable" };
  }

  const { data, error } = await admin.rpc("fulfill_payment_order", {
    p_merchant_order_id: params.merchantOrderId,
    p_provider_payment_id: cleanPaymentId,
    p_verified_amount_paise: params.verifiedAmountPaise,
    p_verified_currency: params.verifiedCurrency,
    p_expected_provider_env: params.expectedProviderEnv,
  });

  if (error || !data || typeof data !== "object") {
    return { ok: false, reason: error?.message || "fulfillment_failed" };
  }

  const rpcResult = data as FulfillmentRpcResult;
  const cleanMethod = params.paymentMethod?.trim().slice(0, 64);
  if (rpcResult.ok && cleanMethod) {
    try {
      await admin
        .from("payment_orders")
        .update({ payment_method: cleanMethod })
        .eq("merchant_order_id", params.merchantOrderId)
        .eq("provider_env", params.expectedProviderEnv)
        .is("payment_method", null);
    } catch {
      // Non-blocking if migration hasn't been applied yet
    }
  }

  // Dispatch strictly ONE confirmation email on the atomic `created -> paid` transition
  if (rpcResult.ok && !rpcResult.already_fulfilled) {
    runBackgroundTask(
      dispatchPurchaseConfirmationEmail(params.merchantOrderId).catch(() => {})
    );
  }

  return rpcResult;
}
