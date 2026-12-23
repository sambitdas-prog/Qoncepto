import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import {
  formatCashfreePaymentMethod,
  fulfillVerifiedPaymentOrder,
  getCashfreeConfig,
  getCashfreeWebhookSecret,
  verifyCashfreeWebhookSignature,
  type CashfreePaymentEntry,
} from "@/lib/payments/cashfree";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;

interface CashfreeWebhookPayload {
  type?: string;
  data?: {
    order?: {
      order_id?: string;
      order_amount?: number;
      order_currency?: string;
    };
    payment?: CashfreePaymentEntry;
  };
}

/**
 * Authoritative Cashfree PG v3 server-to-server webhook handler.
 * Verifies `x-webhook-timestamp` + `x-webhook-signature` (HMAC-SHA256 Base64)
 * over the exact raw body before parsing JSON, then atomically fulfills orders.
 */
export async function POST(request: NextRequest) {
  const config = getCashfreeConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Payment gateway is not configured." },
      { status: 503 }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_WEBHOOK_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  }

  const signatureCheck = await verifyCashfreeWebhookSignature({
    rawBody,
    timestamp: request.headers.get("x-webhook-timestamp"),
    signature: request.headers.get("x-webhook-signature"),
    secretKey: getCashfreeWebhookSecret(config),
  });

  if (!signatureCheck.valid) {
    return NextResponse.json(
      { error: signatureCheck.reason || "Invalid webhook signature." },
      { status: 401 }
    );
  }

  let payload: CashfreeWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as CashfreeWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const eventType = String(payload.type ?? "").toUpperCase();
  const merchantOrderId = payload.data?.order?.order_id?.trim();

  if (!merchantOrderId) {
    return NextResponse.json({ ok: true, ignored: "missing_order_id" });
  }

  if (eventType === "PAYMENT_SUCCESS_WEBHOOK") {
    const payment = payload.data?.payment;
    const order = payload.data?.order;
    const paymentStatus = String(payment?.payment_status ?? "").toUpperCase();

    if (paymentStatus !== "SUCCESS") {
      return NextResponse.json({ ok: true, ignored: "non_success_status" });
    }

    const amount =
      typeof payment?.payment_amount === "number"
        ? payment.payment_amount
        : order?.order_amount;
    const currency =
      payment?.payment_currency || order?.order_currency || "INR";

    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Invalid payment amount." },
        { status: 400 }
      );
    }

    const providerPaymentId = payment?.cf_payment_id
      ? String(payment.cf_payment_id).trim()
      : "";
    if (!providerPaymentId) {
      return NextResponse.json(
        { error: "Missing payment reference." },
        { status: 400 }
      );
    }

    const result = await fulfillVerifiedPaymentOrder({
      merchantOrderId,
      providerPaymentId,
      verifiedAmountPaise: Math.round(amount * 100),
      verifiedCurrency: String(currency).toUpperCase(),
      expectedProviderEnv: config.env,
      paymentMethod: formatCashfreePaymentMethod(payment),
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.reason || "Fulfillment rejected." },
        { status: result.reason === "order_not_found" ? 404 : 400 }
      );
    }

    revalidatePath("/app", "layout");
    revalidatePath("/app/dashboard");
    return NextResponse.json({
      ok: true,
      fulfilled: !result.already_fulfilled,
    });
  }

  if (
    eventType === "PAYMENT_FAILED_WEBHOOK" ||
    eventType === "PAYMENT_USER_DROPPED_WEBHOOK"
  ) {
    const admin = createAdminSupabaseClient();
    if (admin) {
      await admin
        .from("payment_orders")
        .update({
          status: eventType === "PAYMENT_FAILED_WEBHOOK" ? "failed" : "cancelled",
          updated_at: new Date().toISOString(),
        })
        .eq("merchant_order_id", merchantOrderId)
        .eq("provider_env", config.env)
        .eq("status", "created");
    }
    return NextResponse.json({ ok: true, recorded: eventType });
  }

  return NextResponse.json({ ok: true, ignored: eventType || "unknown" });
}
