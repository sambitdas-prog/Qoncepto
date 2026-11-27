import type { Metadata } from "next";
import { AuthInteractivePortal } from "@/components/auth/AuthInteractivePortal";
import { createPageMetadata } from "@/lib/seo/config";

export const metadata: Metadata = createPageMetadata({
  title: "Sign In",
  description:
    "Sign in to your Qoncepto student workspace to access university-aligned engineering syllabus blueprints, verified derivations, and past exam archives.",
  path: "/sign-in",
});

export default function SignInPage() {
  return <AuthInteractivePortal mode="sign-in" />;
}
