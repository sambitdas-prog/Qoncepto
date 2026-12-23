import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getTrustedOriginFromUrl } from "@/lib/security/crypto-edge";
import {
  DEVICE_COOKIE_NAME,
  RECOVERY_FLOW_COOKIE_NAME,
  checkVerifiedStudentIdentity,
  isSupabaseSessionCookieName,
  isTransientSupabaseAuthError,
  verifyUserDeviceSession,
} from "@/lib/security/device-session";

const PROTECTED_PREFIXES = ["/app", "/onboarding"];
const AUTH_PREFIXES = ["/sign-in", "/sign-up"];
const PUBLIC_STATIC_ROUTES = new Set([
  "/about",
  "/academic-disclaimer",
  "/contact",
  "/copyright-policy",
  "/fair-usage",
  "/privacy",
  "/refund-policy",
  "/shipping-delivery",
  "/terms",
]);

function buildContentSecurityPolicy(): string {
  const supabaseOrigin = getTrustedOriginFromUrl(
    process.env.NEXT_PUBLIC_SUPABASE_URL
  );
  const supabaseWsOrigin = supabaseOrigin
    ? supabaseOrigin.replace(/^http/, "ws")
    : null;
  const mediaGatekeeperOrigin = getTrustedOriginFromUrl(
    process.env.MEDIA_GATEKEEPER_URL
  );
  const isDev = process.env.NODE_ENV !== "production";

  const connectSources = [
    "'self'",
    "blob:",
    supabaseOrigin,
    supabaseWsOrigin,
    mediaGatekeeperOrigin,
    "https://cloudflareinsights.com",
    "https://api.iconify.design",
    "https://api.simplesvg.com",
    "https://api.unisvg.com",
    "https://*.cashfree.com",
  ].filter(Boolean);

  const mediaSources = ["'self'", "blob:", mediaGatekeeperOrigin].filter(
    Boolean
  );

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://sdk.cashfree.com${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src ${connectSources.join(" ")}`,
    `media-src ${mediaSources.join(" ")}`,
    "frame-src 'self' blob: https://*.cashfree.com",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "object-src 'self' blob:",
    "base-uri 'self'",
    "form-action 'self' https://*.cashfree.com",
    "frame-ancestors 'self'",
  ];

  return directives.join("; ");
}

function attachCsp(response: NextResponse): NextResponse {
  response.headers.set("Content-Security-Policy", buildContentSecurityPolicy());
  return response;
}

/**
 * Creates a redirect response while preserving any session/cookie mutations
 * written onto `sourceResponse` (e.g. token refreshes or sign-out deletions).
 */
function redirectWithCookies(
  url: URL,
  sourceResponse: NextResponse
): NextResponse {
  const redirectRes = NextResponse.redirect(url);
  for (const cookie of sourceResponse.cookies.getAll()) {
    redirectRes.cookies.set(cookie);
  }
  return attachCsp(redirectRes);
}

function clearAuthCookiesOnResponse(
  res: NextResponse,
  allCookies: Array<{ name: string }>
): void {
  res.cookies.set(DEVICE_COOKIE_NAME, "", {
    path: "/",
    maxAge: 0,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  for (const c of allCookies) {
    if (isSupabaseSessionCookieName(c.name)) {
      res.cookies.delete(c.name);
    }
  }
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { pathname, searchParams } = request.nextUrl;

  // Fast-path for public static policy/company documents: attach CSP headers without
  // blocking on a remote Supabase Auth round-trip (zero user data on these routes).
  if (PUBLIC_STATIC_ROUTES.has(pathname)) {
    return attachCsp(supabaseResponse);
  }

  const isProtectedRoute = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  const isAuthRoute = AUTH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  // FAIL CLOSED on protected routes if Supabase config is missing in the runtime
  if (!supabaseUrl || !supabaseKey) {
    if (isProtectedRoute) {
      return new NextResponse("Authentication service unavailable.", {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      });
    }
    return attachCsp(supabaseResponse);
  }

  const isServerAction =
    request.method === "POST" && request.headers.has("next-action");

  // Server Actions authenticate and refresh cookies directly inside each action
  if (isServerAction) {
    return supabaseResponse;
  }

  // Forward auth codes / token_hash links arriving at "/" or "/reset-password"
  // straight to "/auth/callback" so verification and HttpOnly session stamping happen server-side.
  const hasCallbackParams =
    searchParams.has("code") ||
    searchParams.has("token_hash") ||
    searchParams.get("type") === "recovery" ||
    searchParams.has("error_code") ||
    searchParams.has("error_description");

  if (pathname === "/" && hasCallbackParams) {
    const callbackUrl = request.nextUrl.clone();
    callbackUrl.pathname = "/auth/callback";
    return attachCsp(NextResponse.redirect(callbackUrl));
  }

  if (
    pathname === "/reset-password" &&
    (searchParams.has("code") || searchParams.has("token_hash"))
  ) {
    const callbackUrl = request.nextUrl.clone();
    callbackUrl.pathname = "/auth/callback";
    if (!callbackUrl.searchParams.has("next")) {
      callbackUrl.searchParams.set("next", "/reset-password");
    }
    return attachCsp(NextResponse.redirect(callbackUrl));
  }

  // If a password recovery flow cookie is active and Supabase redirected to "/" or "/app/*",
  // route the user straight to "/reset-password".
  const hasRecoveryFlowCookie =
    request.cookies.get(RECOVERY_FLOW_COOKIE_NAME)?.value === "1";
  if (
    hasRecoveryFlowCookie &&
    (pathname === "/" || pathname.startsWith("/app"))
  ) {
    const resetUrl = request.nextUrl.clone();
    resetUrl.pathname = "/reset-password";
    const res = NextResponse.redirect(resetUrl);
    res.cookies.delete(RECOVERY_FLOW_COOKIE_NAME);
    return attachCsp(res);
  }

  const allCookies = request.cookies.getAll();
  const hasAuthCookie = allCookies.some((c) =>
    isSupabaseSessionCookieName(c.name)
  );

  // Fast-path for unauthenticated requests: Avoid unnecessary remote round-trips
  if (!hasAuthCookie) {
    if (isProtectedRoute) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/sign-in";
      redirectUrl.search = "";
      return attachCsp(NextResponse.redirect(redirectUrl));
    }
    return attachCsp(supabaseResponse);
  }

  // Active or pending session detected: cryptographically validate & refresh token
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const isPrefetchRequest =
    request.headers.get("next-router-prefetch") === "1" ||
    request.headers.get("purpose") === "prefetch";

  let {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  // Retry once on transient network/5xx/429/refresh-race blips before treating
  // the session as unreachable, and NEVER wipe cookies on transient failures.
  if (!user && isTransientSupabaseAuthError(authError)) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const retryRes = await supabase.auth.getUser();
    user = retryRes.data.user;
    authError = retryRes.error;
  }

  if (!user && isTransientSupabaseAuthError(authError)) {
    if (isProtectedRoute) {
      return new NextResponse(
        "Temporary connection issue verifying your session. Please retry.",
        {
          status: 503,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": "1",
          },
        }
      );
    }
    return attachCsp(supabaseResponse);
  }

  // 0a. Reject anonymous, unconfirmed, or disposable-email accounts
  if (user) {
    const identity = checkVerifiedStudentIdentity(user);
    if (!identity.ok) {
      await supabase.auth.signOut({ scope: "local" });
      if (isProtectedRoute) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = "/sign-in";
        redirectUrl.search =
          identity.reason === "disposable_email"
            ? "?error=Temporary+or+disposable+email+services+are+strictly+blocked"
            : "?error=Please+verify+your+email+address+before+accessing+your+workspace";
        const res = redirectWithCookies(redirectUrl, supabaseResponse);
        clearAuthCookiesOnResponse(res, allCookies);
        return res;
      }
      clearAuthCookiesOnResponse(supabaseResponse, allCookies);
      return attachCsp(supabaseResponse);
    }
  }

  // 0b. Fail-closed server-authoritative Single-Device Session Enforcement:
  // `app_metadata.active_device_hash` is writable ONLY via SUPABASE_SERVICE_ROLE_KEY.
  // Any session without a matching HttpOnly `qoncepto_device_token` cookie (including
  // direct GoTrue API logins that bypassed Qoncepto's auth actions) is rejected.
  const browserDeviceToken =
    request.cookies.get(DEVICE_COOKIE_NAME)?.value?.trim() || null;
  const deviceVerification = user
    ? await verifyUserDeviceSession(user, browserDeviceToken)
    : null;
  const isDeviceSessionValid = Boolean(deviceVerification?.valid);

  if (user && isProtectedRoute && !isDeviceSessionValid) {
    await supabase.auth.signOut({ scope: "local" });
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/sign-in";
    redirectUrl.search =
      deviceVerification &&
      !deviceVerification.valid &&
      (deviceVerification.reason === "mismatch" ||
        deviceVerification.reason === "revoked")
        ? "?reason=session_replaced"
        : "";
    const res = redirectWithCookies(redirectUrl, supabaseResponse);
    clearAuthCookiesOnResponse(res, allCookies);
    return res;
  }

  // 1. Intercept invalid session visitors trying to access protected academic routes
  if (isProtectedRoute && !user) {
    // Background hover/link prefetches must NEVER wipe active browser cookies
    if (isPrefetchRequest) {
      return new NextResponse(null, {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      });
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/sign-in";
    redirectUrl.search = "";
    const res = redirectWithCookies(redirectUrl, supabaseResponse);
    clearAuthCookiesOnResponse(res, allCookies);
    return res;
  }

  // 2. Redirect already-authenticated students away from "/", "/sign-in", or "/sign-up"
  // (Only when their server-verified device session is valid)
  if (
    (isAuthRoute || pathname === "/") &&
    user &&
    isDeviceSessionValid &&
    searchParams.get("reason") !== "session_replaced"
  ) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/app/dashboard";
    redirectUrl.search = "";
    return redirectWithCookies(redirectUrl, supabaseResponse);
  }

  return attachCsp(supabaseResponse);
}

export default middleware;

export const config = {
  matcher: [
    // Run on all app/auth/public page routes; exclude Next internals, API routes (which
    // enforce authoritative auth directly in Route Handlers), and anchored static public assets.
    // Never use a broad extension negative lookahead that could skip `/app/foo.png`.
    "/((?!_next/|api/|trpc/|pdfjs/|sitemap\\.xml|robots\\.txt|favicon\\.ico|icon\\.png|og-image\\.png|auth_hero\\.svg|logo[^/]*\\.(?:png|svg|webp)|loaders/|manifest\\.webmanifest).*)",
  ],
};
