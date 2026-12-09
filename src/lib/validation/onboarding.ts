import { z } from "zod";
import { UUID_LIKE_REGEX } from "@/lib/security/crypto-edge";

export const entityIdSchema = z
  .string()
  .trim()
  .regex(UUID_LIKE_REGEX, "Invalid identifier format.");

export const completeOnboardingSchema = z.object({
  semesterId: z
    .string()
    .trim()
    .regex(UUID_LIKE_REGEX, "Please select a valid semester."),
  collegeCourseDepartmentId: z
    .string()
    .trim()
    .regex(UUID_LIKE_REGEX, "Please select a valid department."),
});

export const fullAcademicProfileSchema = z.object({
  universityId: z
    .string()
    .trim()
    .regex(UUID_LIKE_REGEX, "Please select a valid university."),
  collegeId: z
    .string()
    .trim()
    .regex(UUID_LIKE_REGEX, "Please select a valid college."),
  collegeCourseId: z
    .string()
    .trim()
    .regex(UUID_LIKE_REGEX, "Please select a valid course or degree."),
  collegeCourseDepartmentId: z
    .string()
    .trim()
    .regex(
      UUID_LIKE_REGEX,
      "Please select a valid department / specialization."
    ),
  semesterId: z
    .string()
    .trim()
    .regex(UUID_LIKE_REGEX, "Please select a valid current semester."),
});

export type CompleteOnboardingInput = z.infer<typeof completeOnboardingSchema>;
export type FullAcademicProfileInput = z.infer<
  typeof fullAcademicProfileSchema
>;
