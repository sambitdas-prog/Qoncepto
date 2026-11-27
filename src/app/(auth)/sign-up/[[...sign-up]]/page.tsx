import type { Metadata } from "next";
import { AuthInteractivePortal } from "@/components/auth/AuthInteractivePortal";
import { createPageMetadata } from "@/lib/seo/config";

export const metadata: Metadata = createPageMetadata({
  title: "Create Student Account",
  description:
    "Create your free Qoncepto student account to organize your engineering semester with MAKAUT, WBSCTE, and AICTE syllabus-mapped study notes and derivations.",
  path: "/sign-up",
});

export default function SignUpPage() {
  return <AuthInteractivePortal mode="sign-up" />;
}
