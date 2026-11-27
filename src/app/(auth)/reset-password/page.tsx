import type { Metadata } from "next";
import { ResetPasswordPortal } from "@/components/auth/ResetPasswordPortal";
import { createPageMetadata } from "@/lib/seo/config";

export const metadata: Metadata = createPageMetadata({
  title: "Account Recovery & Reset Password",
  description:
    "Securely update your Qoncepto password or proceed directly to your semester workspace.",
  path: "/reset-password",
  noIndex: true,
});

export default function ResetPasswordPage() {
  return <ResetPasswordPortal />;
}
