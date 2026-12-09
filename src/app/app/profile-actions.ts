"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { completeOnboarding } from "@/app/onboarding/actions";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { PLATFORM_INFO } from "@/lib/legal/navigation";
import { isEmailProviderConfigured, sendPlatformEmail } from "@/lib/mail/mailer";
import {
  FEEDBACK_COOLDOWN_COOKIE,
  escapeHtml,
} from "@/lib/security/crypto-edge";
import {
  applyFeedbackCooldownCookie,
  createSignedCooldownToken,
  verifySignedCooldownActive,
} from "@/lib/security/session-lock";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  createServerSupabaseClient,
  getAuthenticatedUser,
} from "@/lib/supabase/server";
import {
  avatarUrlSchema,
  feedbackSchema,
  fullNameSchema,
  type FeedbackCategory,
} from "@/lib/validation/profile";

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  syllabus: "Syllabus / Notes Issue",
  bug: "Bug Report",
  feature: "Feature Suggestion",
  other: "General Question / Feedback",
};

const FEEDBACK_COOLDOWN_SECONDS = 60;

export async function updateStudentDisplayName(rawName: string): Promise<{
  success: boolean;
  fullName?: string;
  firstName?: string;
  error?: string;
}> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      success: false,
      error: "Your session expired. Please sign in again.",
    };
  }

  const parsed = fullNameSchema.safeParse(rawName);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid full name.",
    };
  }

  const fullName = parsed.data.replace(/\s+/g, " ").trim();
  const firstName = fullName.split(/\s+/)[0] || "Student";

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.updateUser({
    data: {
      full_name: fullName,
      first_name: firstName,
    },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  // Keep `public.student_profiles.full_name` in sync via server-only admin client
  // (direct client UPDATE on `student_profiles` is revoked under zero-trust RLS).
  const writeClient = createAdminSupabaseClient() ?? supabase;
  await writeClient
    .from("student_profiles")
    .update({
      full_name: fullName,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  revalidatePath("/app", "layout");
  return { success: true, fullName, firstName };
}

export async function updateStudentAvatar(rawAvatarUrl: string | null): Promise<{
  success: boolean;
  avatarUrl?: string | null;
  error?: string;
}> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      success: false,
      error: "Your session expired. Please sign in again.",
    };
  }

  const parsed = avatarUrlSchema.safeParse(rawAvatarUrl);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid avatar image.",
    };
  }

  const nextUrl = parsed.data && parsed.data.length > 0 ? parsed.data : null;

  // Enforce strict own-user ownership and configured Supabase origin for external avatar URLs
  if (nextUrl && nextUrl.startsWith("https://")) {
    try {
      const parsedUrl = new URL(nextUrl);
      const configuredSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      if (!configuredSupabaseUrl) {
        return {
          success: false,
          error: "Avatar storage origin is not configured.",
        };
      }
      const expectedOrigin = new URL(configuredSupabaseUrl).origin;
      const requiredPrefix = `/storage/v1/object/public/avatars/${user.id}/avatar.`;
      if (
        parsedUrl.origin !== expectedOrigin ||
        !parsedUrl.pathname.startsWith(requiredPrefix)
      ) {
        return {
          success: false,
          error: "Avatar URL must belong to your own student storage folder.",
        };
      }
    } catch {
      return { success: false, error: "Invalid avatar URL." };
    }
  }

  const supabase = await createServerSupabaseClient();

  if (!nextUrl) {
    // Purge avatar files from Supabase Storage bucket so no orphans remain
    await supabase.storage
      .from("avatars")
      .remove([
        `${user.id}/avatar.webp`,
        `${user.id}/avatar.jpg`,
        `${user.id}/avatar.png`,
      ])
      .catch(() => {});
  }

  const { error } = await supabase.auth.updateUser({
    data: {
      avatar_url: nextUrl ?? "",
    },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/app", "layout");
  return { success: true, avatarUrl: nextUrl };
}

export async function updateStudentAcademicStream(
  semesterId: string,
  collegeCourseDepartmentId: string
): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    await completeOnboarding(semesterId, collegeCourseDepartmentId);
    revalidatePath("/app", "layout");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not update academic details.",
    };
  }
}

export async function submitStudentFeedback(input: {
  category: FeedbackCategory;
  message: string;
  pagePath?: string;
}): Promise<{
  success: boolean;
  error?: string;
  fallbackMailto?: string;
}> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      success: false,
      error: "Your session expired. Please sign in again.",
    };
  }

  // Enforce 60-second server-signed HttpOnly cooldown to prevent email relay spam
  const cookieStore = await cookies();
  const cooldownCookie =
    cookieStore.get(FEEDBACK_COOLDOWN_COOKIE)?.value || null;
  const cooldown = await verifySignedCooldownActive(cooldownCookie, user.id);
  if (cooldown.active) {
    return {
      success: false,
      error: `Please wait ${cooldown.remainingSeconds} seconds before sending another feedback message.`,
    };
  }

  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message || "Please check your feedback input.",
    };
  }

  const { category, message, pagePath } = parsed.data;
  const categoryLabel = CATEGORY_LABELS[category];
  const academic = await getStudentAcademicContext(user.id).catch(() => null);

  const recipient =
    process.env.FEEDBACK_EMAIL ||
    process.env.SMTP_USER ||
    PLATFORM_INFO.emails.support;

  // Strip CR/LF and clamp subject length to prevent SMTP/API header injection
  const safeStudentName = user.fullName
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, 64);
  const subjectLine = `[Qoncepto Beta · ${categoryLabel}] from ${safeStudentName}`.slice(
    0,
    140
  );

  const fallbackMailto = `mailto:${PLATFORM_INFO.emails.support}?subject=${encodeURIComponent(
    subjectLine
  )}&body=${encodeURIComponent(
    `Student: ${safeStudentName} (${user.email})\nAcademic: ${
      academic
        ? `${academic.university.short_name || academic.university.name} · ${academic.college.name} · ${academic.course.short_name || academic.course.name} ${academic.department.short_name} Sem ${academic.semester.semester_number}`
        : "Not set"
    }\nPage: ${pagePath || "/app"}\n\n${message}`
  )}`;

  if (!isEmailProviderConfigured() || !recipient) {
    return {
      success: false,
      error: "Direct mailer is not configured in this environment.",
      fallbackMailto,
    };
  }

  try {
    const academicSummary = academic
      ? `${academic.university.short_name || academic.university.name} · ${academic.college.name} · ${academic.course.short_name || academic.course.name} (${academic.department.short_name}) · Semester ${academic.semester.semester_number}`
      : "Not available";

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; background: #faf8ff; border: 1px solid #e2e8f0; border-radius: 16px;">
        <div style="font-size: 11px; font-weight: 800; color: #5B4DFF; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">
          Qoncepto Early Student Feedback
        </div>
        <h2 style="margin: 0 0 16px 0; font-size: 18px; color: #171b2a;">${escapeHtml(categoryLabel)}</h2>
        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 16px; white-space: pre-wrap; font-size: 14px; color: #1e293b; line-height: 1.6;">${escapeHtml(message)}</div>
        <table style="width: 100%; font-size: 12px; color: #475569; border-collapse: collapse;">
          <tr><td style="padding: 4px 0; font-weight: 600;">Student:</td><td>${escapeHtml(safeStudentName)} (${escapeHtml(user.email || user.phone || user.id)})</td></tr>
          <tr><td style="padding: 4px 0; font-weight: 600;">Academic Stream:</td><td>${escapeHtml(academicSummary)}</td></tr>
          <tr><td style="padding: 4px 0; font-weight: 600;">Route:</td><td>${escapeHtml(pagePath || "/app")}</td></tr>
          <tr><td style="padding: 4px 0; font-weight: 600;">Timestamp:</td><td>${escapeHtml(new Date().toISOString())}</td></tr>
        </table>
      </div>
    `;

    const result = await sendPlatformEmail({
      to: recipient,
      replyTo: user.email || undefined,
      subject: subjectLine,
      html,
    });

    if (!result.sent) {
      return {
        success: false,
        error: result.error || "Unable to send feedback right now.",
        fallbackMailto,
      };
    }

    // Stamp signed 60-second HttpOnly cooldown cookie after successful delivery
    try {
      const nextToken = await createSignedCooldownToken(
        user.id,
        FEEDBACK_COOLDOWN_SECONDS
      );
      applyFeedbackCooldownCookie(
        cookieStore,
        nextToken,
        FEEDBACK_COOLDOWN_SECONDS
      );
    } catch {
      // Never fail feedback confirmation if cooldown cookie couldn't be written
    }

    return { success: true };
  } catch (err) {
    console.error(
      "[Qoncepto Feedback] Failed to deliver feedback email:",
      err instanceof Error ? err.message : err
    );
    return {
      success: false,
      error: "Unable to send feedback right now.",
      fallbackMailto,
    };
  }
}
