"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getStudentActiveEntitlements } from "@/lib/academic/entitlements";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  createCashfreeOrder,
  fetchCashfreeOrderStatus,
  fulfillVerifiedPaymentOrder,
  getCashfreeConfig,
  type CashfreeEnv,
} from "@/lib/payments/cashfree";
import { consumeSlidingWindowRateLimit } from "@/lib/security/action-rate-limit";
import {
  generateRandomHex,
  getTrustedOriginFromUrl,
  isValidUuidLike,
} from "@/lib/security/crypto-edge";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export type CheckoutInitResult =
  | {
      ok: true;
      mode: "cashfree";
      env: CashfreeEnv;
      paymentSessionId: string;
      merchantOrderId: string;
      amountInr: number;
      courseTitle: string;
      planCode: string;
    }
  | {
      ok: false;
      code:
        | "UNAUTHENTICATED"
        | "INVALID_COURSE"
        | "COMING_SOON"
        | "ALREADY_OWNED"
        | "RATE_LIMITED"
        | "GATEWAY_NOT_CONFIGURED"
        | "ERROR";
      message: string;
    };

export type CheckoutVerifyResult =
  | {
      ok: true;
      status: "paid" | "pending" | "failed";
      courseTitle?: string;
      unlockedSemesters?: number[];
      message: string;
    }
  | {
      ok: false;
      message: string;
    };

const ORDER_ID_REGEX = /^qnc_[a-z0-9_]{8,44}$/;

async function resolveAppOrigin(): Promise<string | null> {
  const configured = getTrustedOriginFromUrl(process.env.NEXT_PUBLIC_SITE_URL);
  if (process.env.NODE_ENV === "production") {
    return configured && configured.startsWith("https://") ? configured : null;
  }
  if (configured) return configured;

  const reqHeaders = await headers();
  const host = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
  const proto = reqHeaders.get("x-forwarded-proto") || "http";
  if (host) {
    const derived = getTrustedOriginFromUrl(`${proto}://${host}`);
    if (derived) return derived;
  }
  return "http://localhost:3000";
}

/**
 * Initiates a Cashfree PG v3 checkout order (Sandbox / Test Mode by default).
 * Fails closed when Cashfree credentials are missing, rate-limits per user,
 * records an immutable server-side `payment_orders` row with pinned academic
 * scope (`university_id`, `course_id`, `department_id`), and returns a short-lived
 * `paymentSessionId` for the Cashfree JS SDK modal.
 */
export async function initiateCourseCheckout(
  courseCatalogId: string
): Promise<CheckoutInitResult> {
  if (!isValidUuidLike(courseCatalogId)) {
    return {
      ok: false,
      code: "INVALID_COURSE",
      message: "Invalid course selection.",
    };
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      ok: false,
      code: "UNAUTHENTICATED",
      message: "Please sign in to purchase a course.",
    };
  }

  const rl = consumeSlidingWindowRateLimit({
    namespace: "checkout_init",
    identifier: user.id,
    limit: 5,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      message: `Too many checkout attempts. Please wait ${rl.retryAfterSeconds}s and try again.`,
    };
  }

  const config = getCashfreeConfig();
  if (!config) {
    return {
      ok: false,
      code: "GATEWAY_NOT_CONFIGURED",
      message:
        "Cashfree test gateway credentials are not configured yet. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY (CASHFREE_ENV=sandbox) in .env to enable checkout.",
    };
  }

  const context = await getStudentAcademicContext(user.id);
  if (!context) {
    return {
      ok: false,
      code: "UNAUTHENTICATED",
      message: "Complete your academic onboarding before purchasing.",
    };
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      ok: false,
      code: "ERROR",
      message: "Course checkout service is temporarily unavailable.",
    };
  }

  const [{ data: course, error }, entitlements] = await Promise.all([
    admin
      .from("course_catalog")
      .select(
        "id, plan_code, plan_type, title, price_inr, semester_number, semester_numbers, validity_months, university_id, course_id, department_id, is_active"
      )
      .eq("id", courseCatalogId)
      .eq("university_id", context.university.id)
      .eq("course_id", context.course.id)
      .eq("is_active", true)
      .maybeSingle(),
    getStudentActiveEntitlements(user.id, context),
  ]);

  if (error || !course) {
    return {
      ok: false,
      code: "INVALID_COURSE",
      message: "This course is not available for your degree program.",
    };
  }

  if (course.department_id && course.department_id !== context.department.id) {
    return {
      ok: false,
      code: "INVALID_COURSE",
      message: "This course belongs to a different department.",
    };
  }

  if (
    course.price_inr === null ||
    course.price_inr === undefined ||
    Number(course.price_inr) <= 0
  ) {
    return {
      ok: false,
      code: "COMING_SOON",
      message: "Admissions for this course will open soon.",
    };
  }

  const semesters: number[] = Array.isArray(course.semester_numbers)
    ? course.semester_numbers
        .map((n: unknown) => Number(n))
        .filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 8)
    : [];

  if (semesters.length === 0) {
    return {
      ok: false,
      code: "INVALID_COURSE",
      message: "Course semester mapping is incomplete.",
    };
  }

  const purchasedSemSet = new Set(entitlements.purchasedSemesters);
  const alreadyOwned =
    entitlements.activePlanCodes.includes(course.plan_code) ||
    semesters.every((s) => purchasedSemSet.has(s));

  if (alreadyOwned) {
    return {
      ok: false,
      code: "ALREADY_OWNED",
      message: "You already have active access to all subjects in this course.",
    };
  }

  // Sem 1 & 2 are common across all departments; pin department_id for Sem 3–8
  // so switching department in Profile can NEVER unlock another department's paid batch.
  const isDeptScoped = semesters.some((s) => s >= 3);
  const pinnedDepartmentId = isDeptScoped
    ? course.department_id || context.department.id
    : null;

  const amountInr = Number(course.price_inr);
  const amountPaise = Math.round(amountInr * 100);
  const validityMonths =
    typeof course.validity_months === "number" && course.validity_months > 0
      ? course.validity_months
      : 6;

  const origin = await resolveAppOrigin();
  if (!origin) {
    return {
      ok: false,
      code: "ERROR",
      message: "Checkout origin is not properly configured.",
    };
  }

  // DB-backed flood guard (persists across edge isolates) + pending session reuse
  const nowMs = Date.now();
  const tenMinutesAgoIso = new Date(nowMs - 10 * 60_000).toISOString();
  const { data: recentOrders } = await admin
    .from("payment_orders")
    .select(
      "merchant_order_id, course_catalog_id, provider_env, department_id, amount_paise, status, payment_session_id, created_at"
    )
    .eq("user_id", user.id)
    .gte("created_at", tenMinutesAgoIso)
    .order("created_at", { ascending: false })
    .limit(10);

  if (recentOrders && recentOrders.length > 0) {
    const lastMinuteCount = recentOrders.filter(
      (r) => Date.parse(String(r.created_at)) >= nowMs - 60_000
    ).length;
    if (lastMinuteCount >= 5) {
      return {
        ok: false,
        code: "RATE_LIMITED",
        message: "Too many checkout attempts. Please wait a minute and try again.",
      };
    }

    const reusable = recentOrders.find(
      (r) =>
        r.status === "created" &&
        r.course_catalog_id === course.id &&
        r.provider_env === config.env &&
        r.amount_paise === amountPaise &&
        (r.department_id ?? null) === (pinnedDepartmentId ?? null) &&
        typeof r.payment_session_id === "string" &&
        r.payment_session_id.trim().length > 0
    );
    if (reusable && reusable.payment_session_id) {
      return {
        ok: true,
        mode: "cashfree",
        env: config.env,
        paymentSessionId: reusable.payment_session_id,
        merchantOrderId: reusable.merchant_order_id,
        amountInr,
        courseTitle: course.title,
        planCode: course.plan_code,
      };
    }
  }

  const merchantOrderId = `qnc_${nowMs.toString(36)}_${generateRandomHex(8)}`;

  // 1. Persist authoritative order ledger row BEFORE invoking Cashfree
  const { error: orderInsertError } = await admin.from("payment_orders").insert({
    merchant_order_id: merchantOrderId,
    provider: "cashfree",
    provider_env: config.env,
    user_id: user.id,
    course_catalog_id: course.id,
    university_id: context.university.id,
    course_id: context.course.id,
    department_id: pinnedDepartmentId,
    plan_code: course.plan_code,
    plan_type: course.plan_type === "year" ? "year" : "semester",
    semester_number:
      course.plan_type === "semester" ? course.semester_number : null,
    semester_numbers: semesters,
    validity_months: validityMonths,
    amount_paise: amountPaise,
    currency: "INR",
    status: "created",
  });

  if (orderInsertError) {
    return {
      ok: false,
      code: "ERROR",
      message: "Could not create order record. Please try again.",
    };
  }

  const returnUrl = `${origin}/app/dashboard?tab=explore&cf_order={order_id}`;
  const notifyUrl = `${origin}/api/webhooks/cashfree`;

  // 2. Initialize order with Cashfree PG v3
  const cfResult = await createCashfreeOrder({
    config,
    merchantOrderId,
    amountPaise,
    customerId: user.id,
    customerName: user.fullName || "Qoncepto Student",
    customerEmail: user.email,
    customerPhone: user.phone,
    returnUrl,
    notifyUrl,
    orderNote: `${course.title} (${course.plan_code})`,
  });

  if (!cfResult.ok) {
    await admin
      .from("payment_orders")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("merchant_order_id", merchantOrderId)
      .eq("status", "created");

    return {
      ok: false,
      code: "ERROR",
      message: cfResult.error,
    };
  }

  await admin
    .from("payment_orders")
    .update({
      provider_order_id: cfResult.providerOrderId,
      payment_session_id: cfResult.paymentSessionId,
      updated_at: new Date().toISOString(),
    })
    .eq("merchant_order_id", merchantOrderId);

  return {
    ok: true,
    mode: "cashfree",
    env: config.env,
    paymentSessionId: cfResult.paymentSessionId,
    merchantOrderId,
    amountInr,
    courseTitle: course.title,
    planCode: course.plan_code,
  };
}

/**
 * Authoritative server-side order verification called after Cashfree modal completion
 * or return redirect. Queries Cashfree's API directly (never trusting client state)
 * and atomically fulfills the order + unlocks entitlements via `fulfill_payment_order`.
 */
export async function verifyCashfreeOrderStatus(
  merchantOrderId: string
): Promise<CheckoutVerifyResult> {
  const cleanOrderId = merchantOrderId?.trim();
  if (!cleanOrderId || !ORDER_ID_REGEX.test(cleanOrderId)) {
    return { ok: false, message: "Invalid payment order reference." };
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return { ok: false, message: "Please sign in to verify your payment." };
  }

  const rl = consumeSlidingWindowRateLimit({
    namespace: "checkout_verify",
    identifier: user.id,
    limit: 10,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      message: `Too many verification checks. Please wait ${rl.retryAfterSeconds}s and retry.`,
    };
  }

  const config = getCashfreeConfig();
  if (!config) {
    return { ok: false, message: "Payment gateway is not configured." };
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return { ok: false, message: "Verification service is unavailable." };
  }

  const { data: orderRow, error: orderErr } = await admin
    .from("payment_orders")
    .select("merchant_order_id, user_id, status, amount_paise, currency, semester_numbers, plan_code, course_catalog:course_catalog(title)")
    .eq("merchant_order_id", cleanOrderId)
    .eq("user_id", user.id)
    .eq("provider_env", config.env)
    .maybeSingle();

  if (orderErr || !orderRow) {
    return { ok: false, message: "Payment order not found for your account." };
  }

  const catalogObj = Array.isArray(orderRow.course_catalog)
    ? orderRow.course_catalog[0]
    : orderRow.course_catalog;
  const courseTitle =
    catalogObj && typeof catalogObj.title === "string"
      ? catalogObj.title
      : "Course";
  const orderSemesters: number[] = Array.isArray(orderRow.semester_numbers)
    ? orderRow.semester_numbers.map((n: unknown) => Number(n))
    : [];

  if (orderRow.status === "paid") {
    return {
      ok: true,
      status: "paid",
      courseTitle,
      unlockedSemesters: orderSemesters,
      message: `${courseTitle} is active! All included subjects are unlocked in My Courses.`,
    };
  }

  // Verify authoritatively with Cashfree PG API
  const cfStatus = await fetchCashfreeOrderStatus({
    config,
    merchantOrderId: cleanOrderId,
  });

  if (!cfStatus.ok) {
    return { ok: false, message: cfStatus.error };
  }

  if (cfStatus.orderStatus === "PAID") {
    if (
      cfStatus.verifiedAmountPaise === null ||
      !cfStatus.verifiedCurrency ||
      !cfStatus.providerPaymentId
    ) {
      return {
        ok: false,
        message: "Payment verification returned incomplete transaction details.",
      };
    }

    const fulfillment = await fulfillVerifiedPaymentOrder({
      merchantOrderId: cleanOrderId,
      providerPaymentId: cfStatus.providerPaymentId,
      verifiedAmountPaise: cfStatus.verifiedAmountPaise,
      verifiedCurrency: cfStatus.verifiedCurrency,
      expectedProviderEnv: config.env,
      paymentMethod: cfStatus.paymentMethod,
    });

    if (!fulfillment.ok) {
      return {
        ok: false,
        message: "Payment amount verification failed. Please contact support.",
      };
    }

    revalidatePath("/app", "layout");
    revalidatePath("/app/dashboard");

    return {
      ok: true,
      status: "paid",
      courseTitle,
      unlockedSemesters: orderSemesters,
      message: `${courseTitle} purchased! All included subjects are now unlocked in My Courses.`,
    };
  }

  if (
    cfStatus.orderStatus === "EXPIRED" ||
    cfStatus.orderStatus === "TERMINATED"
  ) {
    await admin
      .from("payment_orders")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("merchant_order_id", cleanOrderId)
      .eq("provider_env", config.env)
      .eq("status", "created");

    return {
      ok: true,
      status: "failed",
      message: "Payment was not completed or expired. No amount was charged.",
    };
  }

  return {
    ok: true,
    status: "pending",
    message:
      "Payment is still processing. Your course will unlock automatically once confirmed.",
  };
}
