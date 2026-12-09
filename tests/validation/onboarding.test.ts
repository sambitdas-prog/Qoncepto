import { describe, expect, it } from "vitest";
import {
  entityIdSchema,
  completeOnboardingSchema,
  fullAcademicProfileSchema,
} from "@/lib/validation/onboarding";

const UUID_UNI = "11111111-1111-4111-8111-111111111111";
const UUID_COL = "22222222-2222-4222-8222-222222222222";
const UUID_COURSE = "33333333-3333-4333-8333-333333333333";
const UUID_DEPT = "44444444-4444-4444-8444-444444444444";
const UUID_SEM = "55555555-5555-4555-8555-555555555555";
// Non-RFC4122 Postgres seed UUID (version/variant nibble = 0)
const UUID_SEED = "00000000-0000-0000-0000-000000000001";

describe("Onboarding Zod Validation Schemas", () => {
  describe("entityIdSchema", () => {
    it("accepts valid UUIDs including Postgres seed UUIDs", () => {
      const result = entityIdSchema.safeParse(UUID_UNI);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(UUID_UNI);
      }

      const seedResult = entityIdSchema.safeParse(UUID_SEED);
      expect(seedResult.success).toBe(true);
    });

    it("trims whitespace from valid UUID inputs", () => {
      const result = entityIdSchema.safeParse(`   ${UUID_COL}   `);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(UUID_COL);
      }
    });

    it("rejects empty, non-UUID, and PostgREST filter-injection strings", () => {
      expect(entityIdSchema.safeParse("").success).toBe(false);
      expect(entityIdSchema.safeParse("    ").success).toBe(false);
      expect(entityIdSchema.safeParse("uni-12345").success).toBe(false);
      expect(
        entityIdSchema.safeParse(`${UUID_UNI},department_id.not.is.null`)
          .success
      ).toBe(false);
      expect(
        entityIdSchema.safeParse("11111111-1111-4111-8111-111111111111; DROP TABLE").success
      ).toBe(false);
    });
  });

  describe("completeOnboardingSchema", () => {
    it("validates valid semester and department UUIDs", () => {
      const result = completeOnboardingSchema.safeParse({
        semesterId: UUID_SEM,
        collegeCourseDepartmentId: UUID_DEPT,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.semesterId).toBe(UUID_SEM);
        expect(result.data.collegeCourseDepartmentId).toBe(UUID_DEPT);
      }
    });

    it("rejects missing fields", () => {
      const result = completeOnboardingSchema.safeParse({
        semesterId: UUID_SEM,
      });
      expect(result.success).toBe(false);
    });

    it("rejects empty or non-UUID values", () => {
      const result = completeOnboardingSchema.safeParse({
        semesterId: UUID_SEM,
        collegeCourseDepartmentId: "   ",
      });
      expect(result.success).toBe(false);

      const injected = completeOnboardingSchema.safeParse({
        semesterId: "sem-1",
        collegeCourseDepartmentId: "ccd-2",
      });
      expect(injected.success).toBe(false);
    });
  });

  describe("fullAcademicProfileSchema", () => {
    it("passes when all 5 valid UUID selections are provided", () => {
      const validProfile = {
        universityId: UUID_UNI,
        collegeId: UUID_COL,
        collegeCourseId: UUID_COURSE,
        collegeCourseDepartmentId: UUID_DEPT,
        semesterId: UUID_SEM,
      };

      const result = fullAcademicProfileSchema.safeParse(validProfile);
      expect(result.success).toBe(true);
    });

    it("fails when any selection is missing, empty, or invalid", () => {
      const incompleteProfile = {
        universityId: UUID_UNI,
        collegeId: UUID_COL,
        collegeCourseId: "",
        collegeCourseDepartmentId: UUID_DEPT,
        semesterId: UUID_SEM,
      };

      const result = fullAcademicProfileSchema.safeParse(incompleteProfile);
      expect(result.success).toBe(false);
    });
  });
});
