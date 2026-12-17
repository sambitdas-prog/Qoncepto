"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ProgressResourceType } from "@/lib/academic/progress-store";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  createServerSupabaseClient,
  getAuthenticatedUser,
} from "@/lib/supabase/server";

const toggleSchema = z.object({
  subjectId: z.string().uuid(),
  resourceType: z.enum(["video", "notes", "ppt", "short_notes"]),
  resourceId: z.string().uuid(),
});

export type ToggleProgressResult =
  | { ok: true; completed: boolean }
  | { ok: false; error: string };

export async function toggleResourceCompletionAction(input: {
  subjectId: string;
  resourceType: ProgressResourceType;
  resourceId: string;
}): Promise<ToggleProgressResult> {
  const parsed = toggleSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid progress payload." };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: "Please sign in to save your progress." };
    }

    const { data, error } = await supabase.rpc("toggle_resource_completion", {
      p_subject_id: parsed.data.subjectId,
      p_resource_type: parsed.data.resourceType,
      p_resource_id: parsed.data.resourceId,
    });

    if (error) {
      return {
        ok: false,
        error: error.message || "Could not update completion status.",
      };
    }

    return { ok: true, completed: Boolean(data) };
  } catch {
    return { ok: false, error: "Network error while saving progress." };
  }
}

export async function resetStudyProgressAction(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return { ok: false, error: "Your session expired. Please sign in again." };
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      ok: false,
      error: "Unable to reset progress right now. Please try again later.",
    };
  }

  try {
    const { error } = await admin
      .from("student_resource_progress")
      .delete()
      .eq("user_id", user.id);

    if (error) {
      return {
        ok: false,
        error: error.message || "Could not reset study progress.",
      };
    }

    revalidatePath("/app", "layout");
    return { ok: true };
  } catch {
    return { ok: false, error: "Network error while resetting progress." };
  }
}
