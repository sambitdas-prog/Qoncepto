import { isEmailProviderConfigured, sendPlatformEmail } from "@/lib/mail/mailer";
import { escapeHtml } from "@/lib/security/crypto-edge";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export interface PurchaseConfirmationEmailPayload {
  toEmail: string;
  studentName: string;
  courseTitle: string;
  semesterNumbers: number[];
  departmentCode: string | null;
  amountInr: number;
  currency: string;
  merchantOrderId: string;
  providerPaymentId: string | null;
  validityMonths: number;
  paidAtIso: string;
  expiresAtIso: string | null;
  isSandbox: boolean;
  siteUrl: string;
}

function formatSemesters(sems: number[]): string {
  if (sems.length === 0) return "Course";
  return sems.map((s) => `SEM-${String(s).padStart(2, "0")}`).join(" + ");
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function buildPurchaseConfirmationEmailHtml(
  payload: PurchaseConfirmationEmailPayload
): string {
  const currentYear = new Date().getFullYear();
  const firstName = escapeHtml(
    payload.studentName.trim().split(/\s+/)[0] || "Student"
  );
  const safeCourseTitle = escapeHtml(payload.courseTitle);
  const safeOrderId = escapeHtml(payload.merchantOrderId);
  const safePaymentId = escapeHtml(payload.providerPaymentId || "Verified");
  const safeAmount = escapeHtml(formatInr(payload.amountInr));
  const safeScope = escapeHtml(
    `${formatSemesters(payload.semesterNumbers)} · ${payload.departmentCode || "Common"}`
  );
  const safeValidity = `${payload.validityMonths} ${
    payload.validityMonths === 1 ? "Month" : "Months"
  }`;

  const paidDateFormatted = new Date(payload.paidAtIso)
    .toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    })
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());

  const expiresDateFormatted = payload.expiresAtIso
    ? new Date(payload.expiresAtIso).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : `${safeValidity} from activation`;

  const cleanSiteUrl =
    payload.siteUrl.replace(/\/$/, "") || "https://qoncepto.com";
  const logoBaseUrl = cleanSiteUrl.includes("localhost")
    ? "https://qoncepto.com"
    : cleanSiteUrl;

  const sandboxBanner = payload.isSandbox
    ? `<tr>
        <td style="background-color: #fffbeb; border-bottom: 1px solid #fde68a; padding: 8px 32px; text-align: center; font-size: 11px; font-weight: 700; color: #92400e; letter-spacing: 0.4px;">
          SANDBOX TEST RECEIPT · NO REAL MONEY CHARGED
        </td>
      </tr>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Payment Confirmed · ${safeCourseTitle} | Qoncepto</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f8fafc; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 480px; background-color: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04); overflow: hidden;">

          <!-- Qoncepto Indigo Accent Bar -->
          <tr>
            <td style="height: 4px; background-color: #5b4dff;"></td>
          </tr>

          ${sandboxBanner}

          <!-- Main Content -->
          <tr>
            <td style="padding: 32px 28px 28px 28px;">

              <!-- Brand Header -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom: 24px;">
                <tr>
                  <td valign="middle" style="width: 46px;">
                    <div style="width: 36px; height: 36px; border-radius: 10px; background-color: #ffffff; border: 1px solid #e2e8f0; overflow: hidden; display: inline-block; line-height: 34px; text-align: center;">
                      <img
                        src="${logoBaseUrl}/logo.png"
                        alt="Q"
                        width="30"
                        height="30"
                        style="display: inline-block; vertical-align: middle; width: 30px; height: 30px; border-radius: 6px; object-fit: contain;"
                      />
                    </div>
                  </td>
                  <td valign="middle">
                    <div style="font-size: 17px; font-weight: 700; color: #0f172a; letter-spacing: -0.3px; line-height: 1.1;">
                      Qoncepto
                    </div>
                    <div style="font-size: 10px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 1.2px; margin-top: 3px;">
                      Syllabus To Mastery
                    </div>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display: inline-block; padding: 4px 10px; border-radius: 999px; background-color: #ecfdf5; border: 1px solid #a7f3d0; font-size: 10px; font-weight: 700; color: #047857; text-transform: uppercase; letter-spacing: 0.6px;">
                      Paid
                    </span>
                  </td>
                </tr>
              </table>

              <!-- Headline & Intro -->
              <h1 style="margin: 0 0 8px 0; font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: -0.3px;">
                You're enrolled, ${firstName}!
              </h1>
              <p style="margin: 0 0 22px 0; font-size: 13.5px; color: #475569; line-height: 1.6;">
                Your payment of <strong style="color: #0f172a;">${safeAmount}</strong> has been confirmed. All subjects inside <strong style="color: #0f172a;">${safeCourseTitle}</strong> (Video Lectures, Teacher PPTs &amp; Short Notes) are now unlocked in your workspace.
              </p>

              <!-- Receipt Summary Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom: 24px;">
                <tr>
                  <td style="background-color: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 12px; padding: 18px;">
                    <div style="font-family: 'Courier New', Courier, Monaco, monospace; font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 1.6px; margin-bottom: 12px; text-align: center;">
                      OFFICIAL PAYMENT RECEIPT
                    </div>

                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size: 12px; color: #475569;">
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Course:</td>
                        <td align="right" style="padding: 5px 0; font-weight: 700; color: #0f172a;">${safeCourseTitle}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Curriculum Scope:</td>
                        <td align="right" style="padding: 5px 0; font-family: 'Courier New', monospace; font-weight: 700; color: #5b4dff;">${safeScope}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Amount Paid:</td>
                        <td align="right" style="padding: 5px 0; font-family: 'Courier New', monospace; font-weight: 800; color: #0f172a;">${safeAmount} (${escapeHtml(payload.currency)})</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Valid Until:</td>
                        <td align="right" style="padding: 5px 0; font-weight: 700; color: #047857;">${escapeHtml(expiresDateFormatted)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Order ID:</td>
                        <td align="right" style="padding: 5px 0; font-family: 'Courier New', monospace; font-size: 11px; color: #334155;">${safeOrderId}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Payment ID:</td>
                        <td align="right" style="padding: 5px 0; font-family: 'Courier New', monospace; font-size: 11px; color: #334155;">${safePaymentId}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748b;">Paid On (IST):</td>
                        <td align="right" style="padding: 5px 0; font-size: 11.5px; color: #334155;">${escapeHtml(paidDateFormatted)} IST</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Primary CTA -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom: 22px;">
                <tr>
                  <td align="center">
                    <a
                      href="${cleanSiteUrl}/app/dashboard?tab=courses"
                      style="display: inline-block; padding: 12px 26px; border-radius: 999px; background-color: #5b4dff; color: #ffffff; font-size: 13px; font-weight: 700; text-decoration: none; letter-spacing: -0.1px;"
                    >
                      Open My Courses &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: 0 0 14px 0; font-size: 12px; color: #64748b; line-height: 1.6;">
                You can view or print this receipt anytime inside <strong style="color: #0f172a;">Settings &rarr; Billing &amp; Purchases</strong>.
              </p>

              <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.5;">
                — <strong style="color: #0f172a; font-weight: 600;">Team Qoncepto</strong>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #fafafa; border-top: 1px solid #f1f5f9; padding: 14px 28px; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #94a3b8; line-height: 1.5;">
                © ${currentYear} Qoncepto · Curricular Standard &amp; Academic Workspace<br />
                Keep this email for your billing and support reference.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Fetches the fulfilled order & student details server-side and dispatches a
 * single purchase confirmation receipt email via the configured HTTP mailer (Brevo/Resend).
 * Never throws so checkout fulfillment is never blocked by email delivery.
 */
export async function dispatchPurchaseConfirmationEmail(
  merchantOrderId: string
): Promise<boolean> {
  if (!isEmailProviderConfigured() || !merchantOrderId) {
    return false;
  }

  const admin = createAdminSupabaseClient();
  if (!admin) return false;

  try {
    const { data: order, error: orderErr } = await admin
      .from("payment_orders")
      .select(
        `
        id,
        user_id,
        merchant_order_id,
        provider_env,
        provider_payment_id,
        plan_code,
        semester_numbers,
        validity_months,
        amount_paise,
        currency,
        paid_at,
        created_at,
        course_catalog:course_catalog (title),
        department:departments (short_name)
      `
      )
      .eq("merchant_order_id", merchantOrderId)
      .maybeSingle();

    if (orderErr || !order) return false;

    const [profileRes, entitlementRes] = await Promise.all([
      admin
        .from("student_profiles")
        .select("full_name, email")
        .eq("user_id", order.user_id)
        .maybeSingle(),
      admin
        .from("user_entitlements")
        .select("expires_at")
        .eq("payment_order_id", order.id)
        .maybeSingle(),
    ]);

    let toEmail = profileRes.data?.email?.trim() || "";
    let studentName = profileRes.data?.full_name?.trim() || "";

    if (!toEmail) {
      const { data: authUser } = await admin.auth.admin.getUserById(
        order.user_id
      );
      toEmail = authUser?.user?.email?.trim() || "";
      if (!studentName) {
        const meta = authUser?.user?.user_metadata as
          | Record<string, unknown>
          | undefined;
        studentName =
          (typeof meta?.full_name === "string" && meta.full_name.trim()) ||
          "Student";
      }
    }

    if (!toEmail) return false;

    const catalogObj = Array.isArray(order.course_catalog)
      ? order.course_catalog[0]
      : order.course_catalog;
    const deptObj = Array.isArray(order.department)
      ? order.department[0]
      : order.department;

    const courseTitle =
      (catalogObj && typeof catalogObj.title === "string"
        ? catalogObj.title
        : null) || String(order.plan_code);

    const semesterNumbers = Array.isArray(order.semester_numbers)
      ? order.semester_numbers
          .map((n: unknown) => Number(n))
          .filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 8)
          .sort((a: number, b: number) => a - b)
      : [];

    const isSandbox = String(order.provider_env || "").toLowerCase() === "sandbox";
    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://qoncepto.com";

    const html = buildPurchaseConfirmationEmailHtml({
      toEmail,
      studentName: studentName || "Student",
      courseTitle,
      semesterNumbers,
      departmentCode:
        deptObj && typeof deptObj.short_name === "string"
          ? deptObj.short_name
          : null,
      amountInr: Math.round(Number(order.amount_paise ?? 0)) / 100,
      currency: String(order.currency || "INR"),
      merchantOrderId: String(order.merchant_order_id),
      providerPaymentId: order.provider_payment_id
        ? String(order.provider_payment_id)
        : null,
      validityMonths: Number(order.validity_months ?? 6),
      paidAtIso: String(order.paid_at || order.created_at),
      expiresAtIso: entitlementRes.data?.expires_at
        ? String(entitlementRes.data.expires_at)
        : null,
      isSandbox,
      siteUrl,
    });

    const subjectPrefix = isSandbox ? "[TEST] " : "";
    const result = await sendPlatformEmail({
      to: toEmail,
      subject: `${subjectPrefix}Payment Confirmed: ${courseTitle} Unlocked | Qoncepto`,
      html,
    });

    if (!result.sent) {
      console.error(
        "[Qoncepto Purchase Email] Failed to dispatch receipt:",
        result.error || "Unknown mailer error"
      );
      return false;
    }

    return true;
  } catch (err) {
    console.error(
      "[Qoncepto Purchase Email] Error dispatching receipt:",
      err instanceof Error ? err.message : err
    );
    return false;
  }
}
