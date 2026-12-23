"use server";

import {
  fetchCashfreePaymentMethod,
  getCashfreeConfig,
} from "@/lib/payments/cashfree";
import { consumeSlidingWindowRateLimit } from "@/lib/security/action-rate-limit";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export interface PurchasedBatchRecord {
  id: string;
  courseTitle: string;
  planCode: string;
  semesterNumbers: number[];
  departmentCode: string | null;
  status: "active" | "expired" | "revoked";
  isCurrentlyActive: boolean;
  startsAt: string;
  expiresAt: string | null;
  paymentOrderId: string | null;
}

export interface PaymentReceiptRecord {
  id: string;
  merchantOrderId: string;
  courseTitle: string;
  planCode: string;
  planType: "semester" | "year";
  semesterNumbers: number[];
  departmentCode: string | null;
  validityMonths: number;
  amountInr: number;
  currency: string;
  status: "created" | "paid" | "failed" | "expired" | "cancelled";
  provider: string;
  paymentMethod: string | null;
  isSandbox: boolean;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  createdAt: string;
  paidAt: string | null;
}

export type BillingHistoryResult =
  | {
      ok: true;
      batches: PurchasedBatchRecord[];
      payments: PaymentReceiptRecord[];
    }
  | {
      ok: false;
      error: string;
    };

function formatPlanFallbackTitle(
  planCode: string,
  semesters: number[]
): string {
  if (semesters.length === 2) {
    const year = Math.ceil(Math.max(...semesters) / 2);
    const ord =
      year === 1 ? "1st" : year === 2 ? "2nd" : year === 3 ? "3rd" : `${year}th`;
    return `${ord} Year Course`;
  }
  if (semesters.length === 1) {
    const sem = semesters[0];
    const ord =
      sem === 1 ? "1st" : sem === 2 ? "2nd" : sem === 3 ? "3rd" : `${sem}th`;
    return `${ord} Semester Course`;
  }
  return planCode;
}

/**
 * Read-only server action returning the authenticated student's purchased
 * course batches (`user_entitlements`) and sanitized payment receipts
 * (`payment_orders`, stripping internal `payment_session_id`).
 */
export async function getStudentBillingHistoryAction(): Promise<BillingHistoryResult> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return { ok: false, error: "Please sign in to view your purchase history." };
  }

  const rl = consumeSlidingWindowRateLimit({
    namespace: "billing_history",
    identifier: user.id,
    limit: 20,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error: `Too many requests. Please wait ${rl.retryAfterSeconds}s and try again.`,
    };
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      ok: false,
      error: "Billing history service is temporarily unavailable.",
    };
  }

  try {
    const ORDERS_BASE_COLUMNS = `
      id,
      merchant_order_id,
      provider,
      provider_env,
      provider_order_id,
      provider_payment_id,
      plan_code,
      plan_type,
      semester_numbers,
      validity_months,
      amount_paise,
      currency,
      status,
      paid_at,
      created_at,
      course_catalog:course_catalog (title),
      department:departments (short_name)
    `;

    const [entitlementsRes, initialOrdersRes, catalogRes] = await Promise.all([
      admin
        .from("user_entitlements")
        .select(
          `
          id,
          plan_code,
          semester_number,
          semester_numbers,
          status,
          starts_at,
          expires_at,
          payment_order_id,
          created_at,
          department:departments (short_name)
        `
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50),
      admin
        .from("payment_orders")
        .select(`${ORDERS_BASE_COLUMNS}, payment_method`)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50),
      admin.from("course_catalog").select("plan_code, title"),
    ]);

    let hasPaymentMethodColumn = true;
    let ordersRes: {
      data: Array<Record<string, unknown>> | null;
      error: unknown;
    } = initialOrdersRes;

    // Graceful fallback if `20261224_payment_orders_payment_method.sql` isn't applied yet
    if (
      initialOrdersRes.error &&
      String(initialOrdersRes.error.message || "").includes("payment_method")
    ) {
      hasPaymentMethodColumn = false;
      ordersRes = await admin
        .from("payment_orders")
        .select(ORDERS_BASE_COLUMNS)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
    }

    if (entitlementsRes.error || ordersRes.error) {
      return {
        ok: false,
        error: "Could not load your billing history right now.",
      };
    }

    const titleByPlanCode = new Map<string, string>();
    for (const row of catalogRes.data ?? []) {
      if (row.plan_code && row.title && !titleByPlanCode.has(row.plan_code)) {
        titleByPlanCode.set(row.plan_code, row.title);
      }
    }

    const nowMs = Date.now();

    const batches: PurchasedBatchRecord[] = (entitlementsRes.data ?? []).map(
      (row) => {
        const sems = new Set<number>();
        if (typeof row.semester_number === "number") {
          sems.add(row.semester_number);
        }
        if (Array.isArray(row.semester_numbers)) {
          for (const n of row.semester_numbers) {
            if (typeof n === "number" && n >= 1 && n <= 8) sems.add(n);
          }
        }
        const sortedSems = Array.from(sems).sort((a, b) => a - b);

        const deptObj = Array.isArray(row.department)
          ? row.department[0]
          : row.department;
        const departmentCode =
          deptObj && typeof deptObj.short_name === "string"
            ? deptObj.short_name
            : null;

        const startsMs = row.starts_at ? Date.parse(row.starts_at) : 0;
        const expiresMs = row.expires_at ? Date.parse(row.expires_at) : null;
        const rawStatus =
          row.status === "revoked" || row.status === "expired"
            ? row.status
            : "active";
        const isExpiredByTime =
          rawStatus === "active" && expiresMs !== null && expiresMs <= nowMs;
        const resolvedStatus: "active" | "expired" | "revoked" = isExpiredByTime
          ? "expired"
          : rawStatus;

        return {
          id: String(row.id),
          courseTitle:
            titleByPlanCode.get(String(row.plan_code)) ||
            formatPlanFallbackTitle(String(row.plan_code), sortedSems),
          planCode: String(row.plan_code),
          semesterNumbers: sortedSems,
          departmentCode,
          status: resolvedStatus,
          isCurrentlyActive:
            resolvedStatus === "active" && startsMs <= nowMs,
          startsAt: String(row.starts_at || row.created_at),
          expiresAt: row.expires_at ? String(row.expires_at) : null,
          paymentOrderId: row.payment_order_id
            ? String(row.payment_order_id)
            : null,
        };
      }
    );

    const payments: PaymentReceiptRecord[] = (ordersRes.data ?? []).map(
      (row) => {
        const sems = Array.isArray(row.semester_numbers)
          ? row.semester_numbers
              .map((n: unknown) => Number(n))
              .filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 8)
              .sort((a: number, b: number) => a - b)
          : [];

        const catalogObj = Array.isArray(row.course_catalog)
          ? row.course_catalog[0]
          : row.course_catalog;
        const deptObj = Array.isArray(row.department)
          ? row.department[0]
          : row.department;

        const courseTitle =
          (catalogObj && typeof catalogObj.title === "string"
            ? catalogObj.title
            : null) ||
          titleByPlanCode.get(String(row.plan_code)) ||
          formatPlanFallbackTitle(String(row.plan_code), sems);

        const rawStatus = String(row.status ?? "created");
        const status: PaymentReceiptRecord["status"] =
          rawStatus === "paid" ||
          rawStatus === "failed" ||
          rawStatus === "expired" ||
          rawStatus === "cancelled"
            ? rawStatus
            : "created";

        return {
          id: String(row.id),
          merchantOrderId: String(row.merchant_order_id),
          courseTitle,
          planCode: String(row.plan_code),
          planType: row.plan_type === "year" ? "year" : "semester",
          semesterNumbers: sems,
          departmentCode:
            deptObj && typeof deptObj.short_name === "string"
              ? deptObj.short_name
              : null,
          validityMonths: Number(row.validity_months ?? 6),
          amountInr: Math.round(Number(row.amount_paise ?? 0)) / 100,
          currency: String(row.currency || "INR"),
          status,
          provider:
            String(row.provider || "cashfree").toLowerCase() === "cashfree"
              ? "Cashfree"
              : String(row.provider || "Cashfree"),
          paymentMethod:
            typeof row.payment_method === "string" &&
            row.payment_method.trim().length > 0
              ? row.payment_method.trim()
              : null,
          isSandbox: String(row.provider_env || "").toLowerCase() === "sandbox",
          providerOrderId: row.provider_order_id
            ? String(row.provider_order_id)
            : null,
          providerPaymentId: row.provider_payment_id
            ? String(row.provider_payment_id)
            : null,
          createdAt: String(row.created_at),
          paidAt: row.paid_at ? String(row.paid_at) : null,
        };
      }
    );

    // Lazily backfill `payment_method` only for paid orders matching the active Cashfree env
    const activeCfEnv = getCashfreeConfig()?.env ?? null;
    const ordersMissingMethod = activeCfEnv
      ? payments
          .filter(
            (p) =>
              p.status === "paid" &&
              !p.paymentMethod &&
              (p.isSandbox ? "sandbox" : "production") === activeCfEnv
          )
          .slice(0, 12)
      : [];
    if (ordersMissingMethod.length > 0) {
      const methods = await Promise.all(
        ordersMissingMethod.map((p) =>
          fetchCashfreePaymentMethod(p.merchantOrderId)
        )
      );
      const persistUpdates: PromiseLike<unknown>[] = [];
      ordersMissingMethod.forEach((order, idx) => {
        const resolved = methods[idx];
        if (!resolved) return;
        order.paymentMethod = resolved;
        if (hasPaymentMethodColumn) {
          persistUpdates.push(
            admin
              .from("payment_orders")
              .update({ payment_method: resolved })
              .eq("id", order.id)
              .is("payment_method", null)
          );
        }
      });
      if (persistUpdates.length > 0) {
        await Promise.allSettled(persistUpdates);
      }
    }

    return { ok: true, batches, payments };
  } catch {
    return {
      ok: false,
      error: "Network error while loading your purchase history.",
    };
  }
}
