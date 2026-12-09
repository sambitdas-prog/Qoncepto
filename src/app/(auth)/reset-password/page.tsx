import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ResetPasswordPortal } from "@/components/auth/ResetPasswordPortal";
import { RECOVERY_GRANT_COOKIE_NAME } from "@/lib/security/device-session";
import { verifyRecoveryGrantToken } from "@/lib/security/session-lock";
import { createPageMetadata } from "@/lib/seo/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = createPageMetadata({
  title: "Account Recovery & Reset Password",
  description:
    "Securely update your Qoncepto password or proceed directly to your semester workspace.",
  path: "/reset-password",
  noIndex: true,
});

type PageProps = {
  searchParams: Promise<{
    code?: string;
    token_hash?: string;
    type?: string;
    error?: string;
    error_description?: string;
  }>;
};

export default async function ResetPasswordPage({ searchParams }: PageProps) {
  const params = await searchParams;

  // Forward direct recovery links containing ?code= or ?token_hash= to /auth/callback
  // so HttpOnly recovery grants and device locks are always minted server-side.
  if (params.code || params.token_hash) {
    const query = new URLSearchParams();
    if (params.code) query.set("code", params.code);
    if (params.token_hash) query.set("token_hash", params.token_hash);
    query.set("type", params.type || "recovery");
    query.set("next", "/reset-password");
    redirect(`/auth/callback?${query.toString()}`);
  }

  const initialError = params.error_description || params.error || null;
  let initialRecoveryValid = false;

  if (!initialError) {
    try {
      const cookieStore = await cookies();
      const grantCookie =
        cookieStore.get(RECOVERY_GRANT_COOKIE_NAME)?.value || null;
      if (grantCookie) {
        const supabase = await createServerSupabaseClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          initialRecoveryValid = await verifyRecoveryGrantToken(
            grantCookie,
            user.id
          );
        }
      }
    } catch {
      initialRecoveryValid = false;
    }
  }

  return (
    <ResetPasswordPortal
      initialRecoveryValid={initialRecoveryValid}
      initialError={initialError}
    />
  );
}
