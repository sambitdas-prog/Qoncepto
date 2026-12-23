"use server";

import { cookies, headers } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { PLATFORM_INFO } from "@/lib/legal/navigation";
import {
  DEVICE_COOKIE_NAME,
  RECOVERY_FLOW_COOKIE_NAME,
  RECOVERY_GRANT_COOKIE_NAME,
  checkVerifiedStudentIdentity,
  isSupabaseSessionCookieName,
  isTransientSupabaseAuthError,
  verifyUserDeviceSession,
} from "@/lib/security/device-session";
import {
  applyDeviceSessionCookie,
  applyRecoveryGrantCookie,
  clearDeviceSessionCookie,
  clearRecoveryGrantCookie,
  createRecoveryGrantToken,
  invalidateServerDeviceSession,
  stampServerDeviceSession,
  verifyRecoveryGrantToken,
} from "@/lib/security/session-lock";
import {
  checkAuthRateLimit,
  clearAuthRateLimit,
  formatCooldownDuration,
  getRateLimitCookieName,
  recordFailedAuthAttempt,
} from "@/lib/security/rate-limit";
import { parseJwtPayload } from "@/lib/supabase/jwt";
import {
  createServerSupabaseClient,
  getAuthenticatedUser,
} from "@/lib/supabase/server";
import {
  DISPOSABLE_EMAIL_DOMAINS,
  DISPOSABLE_MX_PATTERNS,
  HIGH_ABUSE_BURNER_TLDS,
  emailSchema,
  isDisposableEmail,
  otpVerifySchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/validation/auth";
import { changePasswordInProfileSchema } from "@/lib/validation/profile";

export type EmailSecurityResult = {
  allowed: boolean;
  reason?: string;
};

const TRUSTED_MAJOR_DOMAINS = new Set([
  "gmail.com",
  "google.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.co.in",
  "icloud.com",
  "me.com",
  "microsoft.com",
  "proton.me",
  "protonmail.com",
  "zoho.com",
  "zohomail.in",
  "rediffmail.com",
]);

function isTrustedAcademicDomain(domain: string): boolean {
  return (
    domain.endsWith(".edu") ||
    domain.endsWith(".edu.in") ||
    domain.endsWith(".ac.in") ||
    domain.endsWith(".ac.uk") ||
    domain.endsWith(".edu.au")
  );
}

const DOMAIN_CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour TTL
const MAX_DOMAIN_CACHE_SIZE = 5000;

const domainSecurityCache = new Map<
  string,
  { result: EmailSecurityResult; expiresAt: number }
>();

function getCachedDomainResult(domain: string): EmailSecurityResult | null {
  const cached = domainSecurityCache.get(domain);
  if (!cached) return null;
  if (Date.now() > cached.expiresAt) {
    domainSecurityCache.delete(domain);
    return null;
  }
  return cached.result;
}

function setCachedDomainResult(domain: string, result: EmailSecurityResult) {
  if (domainSecurityCache.size >= MAX_DOMAIN_CACHE_SIZE) {
    const oldestKey = domainSecurityCache.keys().next().value;
    if (oldestKey) domainSecurityCache.delete(oldestKey);
  }
  domainSecurityCache.set(domain, {
    result,
    expiresAt: Date.now() + DOMAIN_CACHE_TTL_MS,
  });
}

async function resolveRequestOrigin(): Promise<string> {
  // In local development, prefer the actual localhost/127.0.0.1 request host so
  // PKCE cookies and auth callbacks stay on the same origin instead of jumping to
  // NEXT_PUBLIC_SITE_URL. In production, prefer configured NEXT_PUBLIC_SITE_URL
  // first to prevent Host-header spoofing.
  if (process.env.NODE_ENV !== "production") {
    try {
      const hdrs = await headers();
      const rawHost = hdrs.get("x-forwarded-host") || hdrs.get("host");
      if (rawHost && /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost.trim())) {
        const host = rawHost.trim();
        if (host.startsWith("localhost") || host.startsWith("127.0.0.1")) {
          return `http://${host}`;
        }
      }
    } catch {
      // Fall through to configured site URL
    }
  }

  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to request headers
    }
  }

  try {
    const hdrs = await headers();
    const rawHost = hdrs.get("x-forwarded-host") || hdrs.get("host");
    if (rawHost && /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost.trim())) {
      const host = rawHost.trim();
      const isLocal =
        host.startsWith("localhost") || host.startsWith("127.0.0.1");
      const proto = isLocal ? "http" : "https";
      return `${proto}://${host}`;
    }
  } catch {
    // Fallback below
  }

  return PLATFORM_INFO.url;
}

async function sendDisplacedSessionAlert(params: {
  email: string;
  studentName: string;
  newDeviceRaw: string;
  previousDeviceRaw: string;
  loginTimeIso: string;
}) {
  const siteUrl = await resolveRequestOrigin();

  await Promise.race([
    import("@/lib/mail/security-alert").then(({ sendSessionReplacedEmail }) =>
      sendSessionReplacedEmail({
        toEmail: params.email,
        studentName: params.studentName,
        newDeviceRaw: params.newDeviceRaw,
        previousDeviceRaw: params.previousDeviceRaw,
        loginTimeIso: params.loginTimeIso,
        siteUrl,
      })
    ),
    new Promise<void>((resolve) => setTimeout(resolve, 2500)),
  ]).catch(() => {});
}

interface DohJsonResponse {
  Status?: number;
  Answer?: Array<{
    type?: number;
    data?: string;
  }>;
}

async function resolveMxViaDoH(
  domain: string
): Promise<Array<{ exchange: string; priority: number }>> {
  const endpoints = [
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`,
    `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`,
  ];

  let lastError: unknown = null;

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/dns-json" },
        signal: controller.signal,
      });

      if (!res.ok) {
        lastError = new Error(`DoH HTTP ${res.status}`);
        continue;
      }

      const json = (await res.json()) as DohJsonResponse;
      if (json.Status === 3 || json.Status === 2) {
        const dnsErr = new Error(
          `DNS lookup failed with status ${json.Status}`
        ) as Error & { code?: string };
        dnsErr.code = json.Status === 3 ? "ENOTFOUND" : "ESERVFAIL";
        throw dnsErr;
      }

      const mxRecords: Array<{ exchange: string; priority: number }> = [];
      for (const ans of json.Answer ?? []) {
        if (ans.type !== 15 || typeof ans.data !== "string") continue;
        const parts = ans.data.trim().split(/\s+/);
        if (parts.length >= 2) {
          const priority = Number(parts[0]);
          const exchange = parts.slice(1).join(" ").replace(/\.$/, "");
          if (exchange) {
            mxRecords.push({
              priority: Number.isNaN(priority) ? 10 : priority,
              exchange,
            });
          }
        }
      }
      return mxRecords;
    } catch (err) {
      if ((err as { code?: string })?.code) {
        throw err;
      }
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("DoH lookup failed");
}

async function inspectCustomDomainOnServer(
  domain: string
): Promise<EmailSecurityResult & { cacheable: boolean }> {
  let mxLookupSucceeded = false;

  try {
    const mxRecords = await resolveMxViaDoH(domain);
    mxLookupSucceeded = true;

    if (!mxRecords || mxRecords.length === 0) {
      return {
        allowed: false,
        cacheable: true,
        reason:
          "This email domain does not have a valid mail server. Please use a valid email address.",
      };
    }

    for (const record of mxRecords) {
      const exchange = (record.exchange || "").toLowerCase().replace(/\.$/, "");
      if (!exchange) continue;

      if (DISPOSABLE_EMAIL_DOMAINS.has(exchange)) {
        return {
          allowed: false,
          cacheable: true,
          reason:
            "Temporary or disposable email services are strictly blocked. Please use a valid personal or university email.",
        };
      }

      const mxParts = exchange.split(".");
      const mxTld = mxParts[mxParts.length - 1];
      if (mxTld && HIGH_ABUSE_BURNER_TLDS.has(mxTld)) {
        return {
          allowed: false,
          cacheable: true,
          reason:
            "Temporary or disposable email services are strictly blocked. Please use a valid personal or university email.",
        };
      }

      for (let i = 1; i < mxParts.length - 1; i++) {
        const mxParent = mxParts.slice(i).join(".");
        if (DISPOSABLE_EMAIL_DOMAINS.has(mxParent)) {
          return {
            allowed: false,
            cacheable: true,
            reason:
              "Temporary or disposable email services are strictly blocked. Please use a valid personal or university email.",
          };
        }
      }

      for (const pattern of DISPOSABLE_MX_PATTERNS) {
        if (exchange.includes(pattern)) {
          return {
            allowed: false,
            cacheable: true,
            reason:
              "Temporary or disposable email services are strictly blocked. Please use a valid personal or university email.",
          };
        }
      }
    }
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (
      code === "ENOTFOUND" ||
      code === "ENODATA" ||
      code === "ESERVFAIL" ||
      code === "ENOTIMP" ||
      code === "EREFUSED"
    ) {
      return {
        allowed: false,
        cacheable: true,
        reason:
          "This email domain cannot receive mail. Please enter a valid personal or university email.",
      };
    }
  }

  let apiVerified = false;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);

    const [debounceRes, mailcheckRes] = await Promise.allSettled([
      fetch(
        `https://disposable.debounce.io/?email=${encodeURIComponent(`check@${domain}`)}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
          cache: "force-cache",
        }
      ),
      fetch(`https://api.mailcheck.ai/domain/${encodeURIComponent(domain)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "force-cache",
      }),
    ]);
    clearTimeout(timeout);

    if (debounceRes.status === "fulfilled" && debounceRes.value.ok) {
      apiVerified = true;
      const data = (await debounceRes.value.json()) as { disposable?: string };
      if (data.disposable === "true") {
        return {
          allowed: false,
          cacheable: true,
          reason:
            "Temporary or disposable email services are strictly blocked. Please use a valid personal or university email.",
        };
      }
    }

    if (mailcheckRes.status === "fulfilled" && mailcheckRes.value.ok) {
      apiVerified = true;
      const data = (await mailcheckRes.value.json()) as {
        disposable?: boolean;
        mx?: boolean;
      };
      if (data.disposable === true || data.mx === false) {
        return {
          allowed: false,
          cacheable: true,
          reason:
            "Temporary or disposable email services are strictly blocked. Please use a valid personal or university email.",
        };
      }
    }
  } catch {
    // Transient external API timeout — do NOT cache as allowed
  }

  // Only cache positive allow results when at least MX lookup or external API succeeded
  return {
    allowed: true,
    cacheable: mxLookupSucceeded && apiVerified,
  };
}

/**
 * Multi-layer server-side email security gatekeeper (Cloudflare Workers isolate-safe:
 * no cross-request Promise sharing, never caches transient lookup failures as allowed).
 */
export async function verifyEmailSecurityOnServer(
  rawEmail: string
): Promise<EmailSecurityResult> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) {
    return {
      allowed: false,
      reason:
        parsed.error.issues[0]?.message ||
        "Temporary or disposable email addresses are not allowed.",
    };
  }

  const email = parsed.data;
  const domain = email.split("@")[1];

  if (!domain || isDisposableEmail(email)) {
    return {
      allowed: false,
      reason:
        "Temporary or disposable email services are strictly blocked. Please use a valid personal or university email.",
    };
  }

  if (TRUSTED_MAJOR_DOMAINS.has(domain) || isTrustedAcademicDomain(domain)) {
    return { allowed: true };
  }

  const cachedResult = getCachedDomainResult(domain);
  if (cachedResult) {
    return cachedResult;
  }

  const inspected = await inspectCustomDomainOnServer(domain);
  const result: EmailSecurityResult = {
    allowed: inspected.allowed,
    reason: inspected.reason,
  };
  if (inspected.cacheable) {
    setCachedDomainResult(domain, result);
  }
  return result;
}

async function finalizeDeviceSessionForUser(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  user: User,
  deviceInfo?: string
): Promise<{
  ok: boolean;
  deviceToken: string | null;
  replacedPreviousDevice: boolean;
  error?: string;
}> {
  try {
    const identity = checkVerifiedStudentIdentity(user);
    if (!identity.ok) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return {
        ok: false,
        deviceToken: null,
        replacedPreviousDevice: false,
        error: "Email verification is required before signing in.",
      };
    }

    const cookieStore = await cookies();
    const existingDeviceCookie =
      cookieStore.get(DEVICE_COOKIE_NAME)?.value || null;

    // 1. Revoke all other device refresh tokens in Supabase Auth
    await supabase.auth.signOut({ scope: "others" }).catch(() => {});

    // 2. Stamp tamper-proof SHA-256 hash into server-only `app_metadata`
    const stamped = await stampServerDeviceSession({
      user,
      existingCookieToken: existingDeviceCookie,
      deviceInfo,
    });

    if (!stamped.ok || !stamped.deviceToken) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return {
        ok: false,
        deviceToken: null,
        replacedPreviousDevice: false,
        error:
          stamped.error ||
          "Could not initialize secure session lock. Please try again.",
      };
    }

    // 3. Persist the matching token in an HttpOnly; Secure cookie
    applyDeviceSessionCookie(cookieStore, stamped.deviceToken);

    // 4. Send security alert email if an active session on another device was displaced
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

      await sendDisplacedSessionAlert({
        email: user.email,
        studentName,
        newDeviceRaw: deviceInfo || "Web Browser",
        previousDeviceRaw: stamped.previousDeviceInfo,
        loginTimeIso: stamped.loginTimestamp,
      });
    }

    return {
      ok: true,
      deviceToken: stamped.deviceToken,
      replacedPreviousDevice: stamped.replacedPreviousDevice,
    };
  } catch {
    return {
      ok: false,
      deviceToken: null,
      replacedPreviousDevice: false,
      error: "Unable to complete secure device registration.",
    };
  }
}

/**
 * Registers the current browser/device as the sole active session for the authenticated
 * user using tamper-proof server-only `app_metadata.active_device_hash` + HttpOnly cookie.
 */
export async function registerSingleDeviceLogin(deviceInfo?: string): Promise<{
  ok: boolean;
  deviceToken: string | null;
  replacedPreviousDevice: boolean;
  error?: string;
}> {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return {
        ok: false,
        deviceToken: null,
        replacedPreviousDevice: false,
        error: "Session expired.",
      };
    }

    return await finalizeDeviceSessionForUser(supabase, user, deviceInfo);
  } catch {
    return {
      ok: false,
      deviceToken: null,
      replacedPreviousDevice: false,
      error: "Unable to complete secure device registration.",
    };
  }
}

/**
 * Invalidates the active device lock via a `"revoked:<random>"` tombstone (never `null`)
 * and clears all server-side auth & device cookies on sign-out.
 */
export async function clearSingleDeviceSession(): Promise<void> {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      await invalidateServerDeviceSession(user);
    }

    const cookieStore = await cookies();
    clearDeviceSessionCookie(cookieStore);
    clearRecoveryGrantCookie(cookieStore);
    cookieStore.delete(RECOVERY_FLOW_COOKIE_NAME);
  } catch {
    // Ignore cleanup errors during sign-out
  }
}

/**
 * Authoritative Server Action for Student Sign-In (Email + Password).
 * Enforces Zod validation, disposable email blocking, verified email status,
 * single-device session replacement, and HttpOnly cookie minting atomically on the server.
 */
export async function signInWithEmailPasswordAction(input: {
  email: string;
  password: string;
  deviceInfo?: string;
}): Promise<{
  ok: boolean;
  needsEmailVerification?: boolean;
  retryAfterSeconds?: number;
  error?: string;
}> {
  const parsedEmail = emailSchema.safeParse(input.email);
  if (!parsedEmail.success) {
    return {
      ok: false,
      error:
        parsedEmail.error.issues[0]?.message ||
        "Please enter a valid email address.",
    };
  }

  const parsedSignIn = signInSchema.safeParse({
    identifier: parsedEmail.data,
    password: input.password,
  });
  if (!parsedSignIn.success) {
    return {
      ok: false,
      error:
        parsedSignIn.error.issues[0]?.message || "Invalid email or password.",
    };
  }

  const [cookieStore, reqHeaders] = await Promise.all([cookies(), headers()]);
  const rlCookieName = getRateLimitCookieName("signin");
  const rlCookieVal = cookieStore.get(rlCookieName)?.value ?? null;

  const limitStatus = await checkAuthRateLimit({
    scope: "signin",
    identifier: parsedEmail.data,
    cookieValue: rlCookieVal,
    requestHeaders: reqHeaders,
  });
  if (limitStatus.blocked) {
    return {
      ok: false,
      retryAfterSeconds: limitStatus.retryAfterSeconds,
      error: `Too many failed sign-in attempts. Please try again in ${formatCooldownDuration(limitStatus.retryAfterSeconds)}.`,
    };
  }

  const emailSecurity = await verifyEmailSecurityOnServer(parsedEmail.data);
  if (!emailSecurity.allowed) {
    return {
      ok: false,
      error:
        emailSecurity.reason ||
        "Temporary or disposable email services are strictly blocked.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsedEmail.data,
    password: parsedSignIn.data.password,
  });

  if (error || !data.user) {
    if (error?.message.toLowerCase().includes("email not confirmed")) {
      return {
        ok: false,
        needsEmailVerification: true,
        error:
          "Please verify your 6-digit email code to finish activating your account.",
      };
    }

    // Never falsely report "Invalid email or password" or burn password attempts
    // when Supabase Auth hit a transient network error, 5xx/526, or 429 burst limit.
    if (error && isTransientSupabaseAuthError(error)) {
      const status = (error as { status?: number }).status;
      return {
        ok: false,
        error:
          status === 429
            ? "Too many requests right now. Please wait a few seconds and try again."
            : "Connection issue while signing in. Please try again in a moment.",
      };
    }

    const afterFail = await recordFailedAuthAttempt({
      scope: "signin",
      identifier: parsedEmail.data,
      cookieValue: rlCookieVal,
      cookiesApi: cookieStore,
      requestHeaders: reqHeaders,
    });
    if (afterFail.blocked) {
      return {
        ok: false,
        retryAfterSeconds: afterFail.retryAfterSeconds,
        error: `Too many failed sign-in attempts. Please wait ${formatCooldownDuration(afterFail.retryAfterSeconds)} before trying again.`,
      };
    }

    const suffix =
      afterFail.attemptsRemaining <= 2
        ? ` (${afterFail.attemptsRemaining} ${afterFail.attemptsRemaining === 1 ? "attempt" : "attempts"} remaining)`
        : "";
    return { ok: false, error: `Invalid email or password.${suffix}` };
  }

  await clearAuthRateLimit({
    scope: "signin",
    identifier: parsedEmail.data,
    cookiesApi: cookieStore,
    requestHeaders: reqHeaders,
  });

  const identityCheck = checkVerifiedStudentIdentity(data.user);
  if (!identityCheck.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    if (identityCheck.reason === "unconfirmed_email") {
      return {
        ok: false,
        needsEmailVerification: true,
        error:
          "Please verify your 6-digit email code to finish activating your account.",
      };
    }
    return { ok: false, error: "Invalid email or password." };
  }

  const reg = await finalizeDeviceSessionForUser(
    supabase,
    data.user,
    input.deviceInfo
  );
  if (!reg.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return {
      ok: false,
      error: reg.error || "Unable to initialize secure session.",
    };
  }

  return { ok: true };
}

/**
 * Authoritative Server Action for Student Sign-Up (Name + Email + Phone + Strong Password).
 * Enforces multi-layer disposable email checks on the server before creating any account,
 * and rejects unconfirmed auto-sessions.
 */
export async function signUpWithEmailPasswordAction(input: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  deviceInfo?: string;
}): Promise<{
  ok: boolean;
  requiresOtp?: boolean;
  immediateSession?: boolean;
  error?: string;
}> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ||
        "Please check your registration details.",
    };
  }

  const {
    fullName: validName,
    email: validEmail,
    phone: validPhone,
    password: validPassword,
  } = parsed.data;

  const emailSecurity = await verifyEmailSecurityOnServer(validEmail);
  if (!emailSecurity.allowed) {
    return {
      ok: false,
      error:
        emailSecurity.reason ||
        "Temporary or disposable email services are strictly blocked.",
    };
  }

  const nameParts = validName.split(/\s+/);
  const firstName = nameParts[0] || validName;
  const lastName = nameParts.slice(1).join(" ");
  const origin = await resolveRequestOrigin();

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: validEmail,
    password: validPassword,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
      data: {
        full_name: validName,
        first_name: firstName,
        last_name: lastName,
        phone_number: validPhone,
        year: new Date().getFullYear(),
      },
    },
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  // Prevent account enumeration: do not leak whether the email is already registered;
  // transition to the uniform 6-digit OTP verification step instead.
  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return { ok: true, requiresOtp: true };
  }

  // If Supabase returned a session immediately, ONLY allow entry if the email is genuinely confirmed
  if (data.session && data.user) {
    const identity = checkVerifiedStudentIdentity(data.user);
    if (!identity.ok) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return { ok: true, requiresOtp: true };
    }

    const reg = await finalizeDeviceSessionForUser(
      supabase,
      data.user,
      input.deviceInfo
    );
    if (!reg.ok) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return {
        ok: false,
        error: reg.error || "Unable to initialize secure session.",
      };
    }

    return { ok: true, immediateSession: true };
  }

  return { ok: true, requiresOtp: true };
}

/**
 * Authoritative Server Action for 6-digit Sign-Up Email OTP verification.
 */
export async function verifySignUpOtpAction(input: {
  email: string;
  token: string;
  deviceInfo?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const parsedOtp = otpVerifySchema.safeParse({
    identifier: input.email,
    token: input.token,
  });
  if (!parsedOtp.success) {
    return {
      ok: false,
      error:
        parsedOtp.error.issues[0]?.message ||
        "Please enter the complete 6-digit verification code.",
    };
  }

  const parsedEmail = emailSchema.safeParse(input.email);
  if (!parsedEmail.success) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  const emailSecurity = await verifyEmailSecurityOnServer(parsedEmail.data);
  if (!emailSecurity.allowed) {
    return {
      ok: false,
      error:
        emailSecurity.reason ||
        "Temporary or disposable email services are strictly blocked.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: parsedEmail.data,
    token: parsedOtp.data.token,
    type: "signup",
  });

  if (error || !data.user) {
    return {
      ok: false,
      error: error?.message || "Invalid or expired verification code.",
    };
  }

  const identity = checkVerifiedStudentIdentity(data.user);
  if (!identity.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return {
      ok: false,
      error: "Email verification could not be confirmed. Please try again.",
    };
  }

  const reg = await finalizeDeviceSessionForUser(
    supabase,
    data.user,
    input.deviceInfo
  );
  if (!reg.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return {
      ok: false,
      error: reg.error || "Unable to initialize secure session.",
    };
  }

  return { ok: true };
}

/**
 * Server Action to resend a 6-digit Sign-Up verification OTP.
 */
export async function resendSignUpOtpAction(
  rawEmail: string
): Promise<{ ok: boolean; error?: string }> {
  const parsedEmail = emailSchema.safeParse(rawEmail);
  if (!parsedEmail.success) {
    return {
      ok: false,
      error: parsedEmail.error.issues[0]?.message || "Invalid email address.",
    };
  }

  const emailSecurity = await verifyEmailSecurityOnServer(parsedEmail.data);
  if (!emailSecurity.allowed) {
    return {
      ok: false,
      error:
        emailSecurity.reason ||
        "Temporary or disposable email services are strictly blocked.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsedEmail.data,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

/**
 * Server Action to send a Password Recovery email (delivering both the 6-digit
 * recovery OTP `{{ .Token }}` and a fallback `/auth/callback` redirect URL).
 */
export async function requestPasswordResetAction(
  rawEmail: string
): Promise<{ ok: boolean; error?: string }> {
  const parsedEmail = emailSchema.safeParse(rawEmail);
  if (!parsedEmail.success) {
    return {
      ok: false,
      error:
        parsedEmail.error.issues[0]?.message ||
        "Enter a valid email address above first to reset your password.",
    };
  }

  const emailSecurity = await verifyEmailSecurityOnServer(parsedEmail.data);
  if (!emailSecurity.allowed) {
    return {
      ok: false,
      error:
        emailSecurity.reason ||
        "Temporary or disposable email services are strictly blocked.",
    };
  }

  const origin = await resolveRequestOrigin();
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsedEmail.data,
    {
      redirectTo: `${origin}/auth/callback?next=/reset-password&type=recovery`,
    }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

/**
 * Authoritative Server Action for 6-digit Password Recovery OTP verification.
 * Works across any device/browser without PKCE cookie coupling and is immune
 * to email security scanners prefetching clickable links.
 * Stamps the single-device session lock and mints an HttpOnly HMAC-signed
 * `qoncepto_recovery_grant` cookie before transitioning to `/reset-password`.
 */
export async function verifyPasswordRecoveryOtpAction(input: {
  email: string;
  token: string;
  deviceInfo?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const parsedOtp = otpVerifySchema.safeParse({
    identifier: input.email,
    token: input.token,
  });
  if (!parsedOtp.success) {
    return {
      ok: false,
      error:
        parsedOtp.error.issues[0]?.message ||
        "Please enter the complete 6-digit recovery code.",
    };
  }

  const parsedEmail = emailSchema.safeParse(input.email);
  if (!parsedEmail.success) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  const emailSecurity = await verifyEmailSecurityOnServer(parsedEmail.data);
  if (!emailSecurity.allowed) {
    return {
      ok: false,
      error:
        emailSecurity.reason ||
        "Temporary or disposable email services are strictly blocked.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: parsedEmail.data,
    token: parsedOtp.data.token,
    type: "recovery",
  });

  if (error || !data.user) {
    return {
      ok: false,
      error:
        error?.message ||
        "Invalid or expired 6-digit recovery code. Please request a fresh code.",
    };
  }

  const identity = checkVerifiedStudentIdentity(data.user);
  if (!identity.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return {
      ok: false,
      error: "Account email is not eligible for password recovery.",
    };
  }

  const reg = await finalizeDeviceSessionForUser(
    supabase,
    data.user,
    input.deviceInfo
  );
  if (!reg.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return {
      ok: false,
      error: reg.error || "Unable to initialize secure recovery session.",
    };
  }

  const cookieStore = await cookies();
  const grantToken = await createRecoveryGrantToken(data.user.id);
  applyRecoveryGrantCookie(cookieStore, grantToken);
  cookieStore.delete(RECOVERY_FLOW_COOKIE_NAME);

  return { ok: true };
}

/**
 * Authoritative Server Action for in-profile password change:
 * 1. Verifies authenticated & device-locked student.
 * 2. Re-verifies current password ON THE SERVER.
 * 3. Updates password, revokes all other sessions, and rotates `app_metadata.active_device_hash`.
 */
export async function changePasswordInProfileAction(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  deviceInfo?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const student = await getAuthenticatedUser();
  if (!student) {
    return {
      ok: false,
      error: "Your session expired. Please sign in again.",
    };
  }

  const parsed = changePasswordInProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ||
        "Please check your password entries.",
    };
  }

  const supabase = await createServerSupabaseClient();

  if (student.email) {
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: student.email,
      password: parsed.data.currentPassword,
    });
    if (verifyError) {
      return { ok: false, error: "Your current password is incorrect." };
    }
  } else if (student.verifiedPhone) {
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      phone: student.verifiedPhone,
      password: parsed.data.currentPassword,
    });
    if (verifyError) {
      return { ok: false, error: "Your current password is incorrect." };
    }
  } else {
    return {
      ok: false,
      error: "Password updates require a verified email or phone credential.",
    };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.newPassword,
    data: {
      year: new Date().getFullYear(),
    },
  });

  if (updateError) {
    return { ok: false, error: updateError.message };
  }

  // Terminate all other sessions & rotate the server-side single-device lock
  const reg = await registerSingleDeviceLogin(input.deviceInfo);
  if (!reg.ok) {
    return {
      ok: false,
      error:
        reg.error ||
        "Password updated, but session rotation failed. Please sign in again.",
    };
  }

  return { ok: true };
}

/**
 * Handles implicit `#access_token=...&type=recovery` links on `/reset-password`:
 * verifies the tokens server-side via `setSession` + `getUser`, asserts the JWT's
 * `amr` claim contains `recovery`, stamps the device lock, and mints an HttpOnly
 * HMAC-signed `qoncepto_recovery_grant` cookie.
 */
export async function exchangeImplicitRecoverySessionAction(input: {
  accessToken: string;
  refreshToken: string;
  deviceInfo?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!input.accessToken || !input.refreshToken) {
    return { ok: false, error: "Invalid or expired recovery link." };
  }

  const jwt = parseJwtPayload(input.accessToken);
  const hasRecoveryAmr = Boolean(
    jwt?.amr &&
      Array.isArray(jwt.amr) &&
      jwt.amr.some((entry) => entry?.method === "recovery")
  );
  if (!hasRecoveryAmr) {
    return {
      ok: false,
      error: "This link is not a valid password recovery session.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.setSession({
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
  });

  if (error || !data.user) {
    return {
      ok: false,
      error:
        "This password reset link is invalid, expired, or has already been used.",
    };
  }

  const {
    data: { user: verifiedUser },
    error: getUserError,
  } = await supabase.auth.getUser();

  if (getUserError || !verifiedUser) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return {
      ok: false,
      error:
        "This password reset link is invalid, expired, or has already been used.",
    };
  }

  const identity = checkVerifiedStudentIdentity(verifiedUser);
  if (!identity.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return {
      ok: false,
      error: "Account email is not eligible for password recovery.",
    };
  }

  const reg = await registerSingleDeviceLogin(input.deviceInfo);
  if (!reg.ok) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return { ok: false, error: reg.error || "Session setup failed." };
  }

  const cookieStore = await cookies();
  const grantToken = await createRecoveryGrantToken(verifiedUser.id);
  applyRecoveryGrantCookie(cookieStore, grantToken);
  cookieStore.delete(RECOVERY_FLOW_COOKIE_NAME);

  return { ok: true };
}

/**
 * Completes a password recovery reset using the server-verified HttpOnly
 * `qoncepto_recovery_grant` cookie, revokes other sessions, burns the recovery grant,
 * and rotates the server-only device session lock.
 */
export async function completeRecoveryPasswordResetAction(input: {
  password: string;
  confirmPassword: string;
  deviceInfo?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const parsed = resetPasswordSchema.safeParse({
    password: input.password,
    confirmPassword: input.confirmPassword,
  });

  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ||
        "Please check your password entries.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      error:
        "Your recovery session has expired. Please request a fresh password reset link.",
    };
  }

  const cookieStore = await cookies();
  const grantCookie =
    cookieStore.get(RECOVERY_GRANT_COOKIE_NAME)?.value || null;
  const hasValidGrant = await verifyRecoveryGrantToken(grantCookie, user.id);

  if (!hasValidGrant) {
    return {
      ok: false,
      error:
        "This password reset session is no longer valid. Please request a fresh link from the sign-in page.",
    };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.password,
    data: {
      year: new Date().getFullYear(),
    },
  });

  if (updateError) {
    return { ok: false, error: updateError.message };
  }

  // Burn the HttpOnly one-time recovery grant cookie immediately
  clearRecoveryGrantCookie(cookieStore);
  cookieStore.delete(RECOVERY_FLOW_COOKIE_NAME);

  // Revoke other devices & stamp fresh single-device session
  const reg = await registerSingleDeviceLogin(input.deviceInfo);
  if (!reg.ok) {
    return {
      ok: false,
      error:
        reg.error ||
        "Password updated, please sign in with your new password.",
    };
  }

  return { ok: true };
}

/**
 * Burns the HttpOnly recovery grant when the student chooses "Go Direct to Dashboard"
 * on `/reset-password` and ensures their single-device session lock is stamped.
 */
export async function completeRecoveryContinueToDashboardAction(
  deviceInfo?: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { ok: false, error: "Recovery session expired." };
  }

  const cookieStore = await cookies();
  const grantCookie =
    cookieStore.get(RECOVERY_GRANT_COOKIE_NAME)?.value || null;
  const hasValidGrant = await verifyRecoveryGrantToken(grantCookie, user.id);

  if (!hasValidGrant) {
    return {
      ok: false,
      error: "Recovery session expired. Please sign in again.",
    };
  }

  clearRecoveryGrantCookie(cookieStore);
  cookieStore.delete(RECOVERY_FLOW_COOKIE_NAME);

  const reg = await registerSingleDeviceLogin(deviceInfo);
  if (!reg.ok) {
    return { ok: false, error: reg.error || "Session setup failed." };
  }

  return { ok: true };
}

/**
 * Full server-side Sign Out: writes a `"revoked:<random>"` tombstone to
 * `app_metadata.active_device_hash`, revokes Supabase sessions, and wipes all auth cookies.
 */
export async function signOutStudentAction(): Promise<{ ok: boolean }> {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      await invalidateServerDeviceSession(user);
    }

    await supabase.auth.signOut({ scope: "local" }).catch(() => {});

    const cookieStore = await cookies();
    clearDeviceSessionCookie(cookieStore);
    clearRecoveryGrantCookie(cookieStore);
    cookieStore.delete(RECOVERY_FLOW_COOKIE_NAME);
    for (const c of cookieStore.getAll()) {
      if (isSupabaseSessionCookieName(c.name)) {
        cookieStore.delete(c.name);
      }
    }
  } catch {
    // Ignore errors during cleanup
  }

  return { ok: true };
}

/**
 * Lightweight server-side session health check invoked by `<SingleSessionGuard />`
 * on window focus / visibilitychange. Never exposes the HttpOnly device cookie to JS,
 * and distinguishes explicit eviction from transient network errors.
 */
export async function getSessionHealthAction(): Promise<{
  status: "ok" | "replaced" | "invalid" | "transient_error";
}> {
  try {
    const cookieStore = await cookies();
    const hasAuthCookie = cookieStore
      .getAll()
      .some((c) => isSupabaseSessionCookieName(c.name));

    if (!hasAuthCookie) {
      clearDeviceSessionCookie(cookieStore);
      return { status: "invalid" };
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error) {
      // Do NOT kick honest students out on transient network/5xx/429/refresh-race errors
      if (isTransientSupabaseAuthError(error)) {
        return { status: "transient_error" };
      }
      clearDeviceSessionCookie(cookieStore);
      return { status: "invalid" };
    }

    if (!user) {
      clearDeviceSessionCookie(cookieStore);
      return { status: "invalid" };
    }

    const identity = checkVerifiedStudentIdentity(user);
    if (!identity.ok) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      clearDeviceSessionCookie(cookieStore);
      return { status: "invalid" };
    }

    const browserDeviceToken =
      cookieStore.get(DEVICE_COOKIE_NAME)?.value || null;
    const deviceCheck = await verifyUserDeviceSession(user, browserDeviceToken);

    if (!deviceCheck.valid) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      clearDeviceSessionCookie(cookieStore);
      for (const c of cookieStore.getAll()) {
        if (c.name.startsWith("sb-")) {
          cookieStore.delete(c.name);
        }
      }
      return {
        status:
          deviceCheck.reason === "mismatch" || deviceCheck.reason === "revoked"
            ? "replaced"
            : "invalid",
      };
    }

    return { status: "ok" };
  } catch {
    return { status: "transient_error" };
  }
}
