import { NextResponse } from "next/server";
import { getStudentBatchUpdates } from "@/lib/academic/batch-updates";
import { getPurchasedCurriculumSubjects } from "@/lib/academic/entitlements";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { hasPurchasedBatch: false, updates: [] },
      { status: 401 }
    );
  }

  const context = await getStudentAcademicContext(user.id);
  if (!context) {
    return NextResponse.json({ hasPurchasedBatch: false, updates: [] });
  }

  const { subjects } = await getPurchasedCurriculumSubjects(user.id, context);

  const result = await getStudentBatchUpdates(
    user.id,
    context.semester.semester_number,
    subjects,
    context
  );

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
