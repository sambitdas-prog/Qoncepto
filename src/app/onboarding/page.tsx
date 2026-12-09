import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SingleSessionGuard } from "@/components/auth/SingleSessionGuard";
import StudentOnboarding from "@/components/auth/StudentOnboarding";
import { verifyEmailSecurityOnServer } from "@/app/(auth)/actions";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { NO_INDEX_ROBOTS } from "@/lib/seo/config";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  createServerSupabaseClient,
  getAuthenticatedUser,
} from "@/lib/supabase/server";
import { PageTransition } from "@/components/ui/ViewTransitions";
import { getUniversities } from "./actions";

export const metadata: Metadata = {
  title: "Curriculum Onboarding",
  robots: NO_INDEX_ROBOTS,
};

export default async function OnboardingPage() {
  const user = await getAuthenticatedUser();

  if (!user || !user.email) {
    redirect("/sign-in");
  }

  const supabase = await createServerSupabaseClient();

  // Gatekeeper check: block temporary/burner email accounts BEFORE creating any row in `profiles`
  const emailCheck = await verifyEmailSecurityOnServer(user.email);
  if (!emailCheck.allowed) {
    await supabase.auth.signOut();
    redirect(
      "/sign-in?error=Temporary+or+disposable+email+services+are+strictly+blocked"
    );
  }

  // Ensure base profile exists in Supabase for the verified student via server-only admin client
  // (direct `authenticated` INSERT/UPDATE on `profiles` is revoked by zero-trust RLS).
  const writeClient = createAdminSupabaseClient() ?? supabase;
  await writeClient
    .from("profiles")
    .upsert(
      {
        user_id: user.id,
      },
      {
        onConflict: "user_id",
        ignoreDuplicates: true,
      }
    )
    .then(({ error }) => {
      if (error) {
        console.error(
          "Base profile initialization on onboarding page:",
          error.message
        );
      }
    });

  // Check if academic profile is already fully configured, and prefetch universities in parallel
  const [academicContext, initialUniversities] = await Promise.all([
    getStudentAcademicContext(user.id),
    getUniversities().catch(() => []),
  ]);

  // If already onboarded with valid academic data, redirect straight to dashboard
  if (academicContext) {
    redirect("/app/dashboard");
  }

  return (
    <PageTransition>
      <main className="relative min-h-screen bg-[#FAF8FF] px-4 py-8 md:py-14 overflow-hidden selection:bg-[#5B4DFF] selection:text-white">
        {/* Ambient Atmospheric Glows */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[850px] h-[380px] bg-[#F6C844]/20 rounded-full blur-3xl aura-glow-left" />
          <div className="absolute top-1/3 -right-24 w-[600px] h-[400px] bg-[#5B4DFF]/18 rounded-full blur-3xl aura-glow-right" />
          <div className="absolute -bottom-24 -left-20 w-[500px] h-[350px] bg-[#5B4DFF]/12 rounded-full blur-3xl" />
        </div>

        <div className="relative z-10">
          <SingleSessionGuard />
          <StudentOnboarding initialUniversities={initialUniversities} />
        </div>
      </main>
    </PageTransition>
  );
}
