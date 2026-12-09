import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  type EmailOtpType,
  type Session,
  type User,
} from "@supabase/supabase-js";
import { verifyEmailSecurityOnServer } from "@/app/(auth)/actions";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  DEVICE_COOKIE_NAME,
  RECOVERY_FLOW_COOKIE_NAME,
  checkVerifiedStudentIdentity,
} from "@/lib/security/device-session";
import {
  applyDeviceSessionCookie,
  applyRecoveryGrantCookie,
  createRecoveryGrantToken,
  stampServerDeviceSession,
} from "@/lib/security/session-lock";
import { parseJwtPayload } from "@/lib/supabase/jwt";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ALLOWED_NEXT_PREFIXES = ["/app", "/onboarding", "/reset-password"];

/**
 * Strictly sanitizes redirect `next` paths to prevent Open Redirect attacks
 * (including backslash normalization tricks such as `/\evil.com`).
 */
function getSafeNextPath(
  nextParam: string | null,
  origin: string
): string | null {
  if (!nextParam) return null;
  const trimmed = nextParam.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\r\n\0]/.test(trimmed)
  ) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, origin);
    if (parsed.origin !== origin) {
      return null;
    }
    const isAllowed = ALLOWED_NEXT_PREFIXES.some(
      (prefix) =>
        parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`)
    );
    if (!isAllowed) {
      return null;
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/**
 * Detects whether the newly exchanged session is a genuine password recovery flow.
 * Relies strictly on explicit `type === "recovery"`, `/reset-password` target,
 * or verified JWT `amr` containing `{ method: "recovery" }` (never `recovery_sent_at`).
 */
function isPasswordRecoverySession(
  type: EmailOtpType | null,
  safeNext: string | null,
  hasRecoveryCookie: boolean,
  session: Session | null
): boolean {
  if (
    type === "recovery" ||
    safeNext === "/reset-password" ||
    hasRecoveryCookie
  ) {
    return true;
  }

  const jwt = parseJwtPayload(session?.access_token);
  if (
    jwt?.amr &&
    Array.isArray(jwt.amr) &&
    jwt.amr.some((entry) => entry?.method === "recovery")
  ) {
    return true;
  }

  return false;
}

async function finalizeAuthenticatedCallback(params: {
  request: Request;
  origin: string;
  user: User;
  session: Session | null;
  type: EmailOtpType | null;
  safeNext: string | null;
  hasRecoveryCookie: boolean;
  existingDeviceCookie: string | null;
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
}): Promise<NextResponse> {
  const {
    request,
    origin,
    user,
    session,
    type,
    safeNext,
    hasRecoveryCookie,
    existingDeviceCookie,
    supabase,
  } = params;

  const identity = checkVerifiedStudentIdentity(user);
  if (!identity.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    const reasonMsg =
      identity.reason === "disposable_email"
        ? "Temporary or disposable email services are strictly blocked."
        : "Please verify your email address before continuing.";
    return NextResponse.redirect(
      `${origin}/sign-in?error=${encodeURIComponent(reasonMsg)}`
    );
  }

  if (user.email) {
    const emailCheck = await verifyEmailSecurityOnServer(user.email);
    if (!emailCheck.allowed) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return NextResponse.redirect(
        `${origin}/sign-in?error=${encodeURIComponent(
          emailCheck.reason ||
            "Temporary or disposable email services are strictly blocked."
        )}`
      );
    }
  }

  // Revoke older sessions & stamp tamper-proof `app_metadata.active_device_hash`
  await supabase.auth.signOut({ scope: "others" }).catch(() => {});
  const userAgent = request.headers.get("user-agent") || "Web Browser";
  const stamped = await stampServerDeviceSession({
    user,
    existingCookieToken: existingDeviceCookie,
    deviceInfo: userAgent,
  });

  if (!stamped.ok || !stamped.deviceToken) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return NextResponse.redirect(
      `${origin}/sign-in?error=${encodeURIComponent(
        stamped.error || "Could not initialize secure device session."
      )}`
    );
  }

  if (stamped.replacedPreviousDevice && user.email) {
    const studentName =
      (
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email.split("@")[0] ||
        "Student"
      )
        .toString()
        .trim() || "Student";

    await Promise.race([
      import("@/lib/mail/security-alert").then(({ sendSessionReplacedEmail }) =>
        sendSessionReplacedEmail({
          toEmail: user.email!,
          studentName,
          newDeviceRaw: userAgent,
          previousDeviceRaw: stamped.previousDeviceInfo,
          loginTimeIso: stamped.loginTimestamp,
          siteUrl: origin,
        })
      ),
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]).catch(() => {});
  }

  if (isPasswordRecoverySession(type, safeNext, hasRecoveryCookie, session)) {
    const grantToken = await createRecoveryGrantToken(user.id);
    const res = NextResponse.redirect(`${origin}/reset-password`);
    res.cookies.delete(RECOVERY_FLOW_COOKIE_NAME);
    applyRecoveryGrantCookie(res.cookies, grantToken);
    applyDeviceSessionCookie(res.cookies, stamped.deviceToken);
    return res;
  }

  if (safeNext) {
    const res = NextResponse.redirect(`${origin}${safeNext}`);
    applyDeviceSessionCookie(res.cookies, stamped.deviceToken);
    return res;
  }

  const context = await getStudentAcademicContext(user.id);
  const destination = context ? "/app/dashboard" : "/onboarding";
  const res = NextResponse.redirect(`${origin}${destination}`);
  applyDeviceSessionCookie(res.cookies, stamped.deviceToken);
  return res;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const safeNext = getSafeNextPath(searchParams.get("next"), origin);

  const cookieStore = await cookies();
  const hasRecoveryCookie =
    cookieStore.get(RECOVERY_FLOW_COOKIE_NAME)?.value === "1";
  const existingDeviceCookie =
    cookieStore.get(DEVICE_COOKIE_NAME)?.value || null;

  const errorDescription =
    searchParams.get("error_description") || searchParams.get("error");
  if (errorDescription) {
    if (
      safeNext === "/reset-password" ||
      type === "recovery" ||
      hasRecoveryCookie
    ) {
      const res = NextResponse.redirect(
        `${origin}/reset-password?error=${encodeURIComponent(errorDescription)}`
      );
      res.cookies.delete(RECOVERY_FLOW_COOKIE_NAME);
      return res;
    }
    return NextResponse.redirect(
      `${origin}/sign-in?error=${encodeURIComponent(errorDescription)}`
    );
  }

  const supabase = await createServerSupabaseClient();

  // 1. Handle token_hash verification (email recovery & invite links)
  if (token_hash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash,
      type,
    });

    if (!error && data.user) {
      return finalizeAuthenticatedCallback({
        request,
        origin,
        user: data.user,
        session: data.session,
        type,
        safeNext,
        hasRecoveryCookie,
        existingDeviceCookie,
        supabase,
      });
    }
  }

  let recoveryFailureMessage = "Invalid or expired recovery link";

  // 2. Handle PKCE code exchange (preserve multi-flow `sb_flow_id` when present)
  if (code) {
    const flowId = searchParams.get("sb_flow_id") || undefined;
    const { data, error } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined
    );

    if (!error && data.user) {
      return finalizeAuthenticatedCallback({
        request,
        origin,
        user: data.user,
        session: data.session,
        type,
        safeNext,
        hasRecoveryCookie,
        existingDeviceCookie,
        supabase,
      });
    }

    if (
      error &&
      (error.code === "pkce_code_verifier_not_found" ||
        /code verifier/i.test(error.message || ""))
    ) {
      recoveryFailureMessage =
        "This recovery link must be opened in the same browser where it was requested. Request a new code on the sign-in page and enter the 6-digit recovery code instead.";
    }
  }

  // 3. Fallback error redirects
  if (
    safeNext === "/reset-password" ||
    type === "recovery" ||
    hasRecoveryCookie
  ) {
    const res = NextResponse.redirect(
      `${origin}/reset-password?error=${encodeURIComponent(recoveryFailureMessage)}`
    );
    res.cookies.delete(RECOVERY_FLOW_COOKIE_NAME);
    return res;
  }

  return NextResponse.redirect(
    `${origin}/sign-in?error=Could+not+verify+authentication+code`
  );
}
