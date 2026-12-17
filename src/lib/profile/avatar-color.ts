const AVATAR_COLOR_PALETTE = [
  "bg-gradient-to-br from-[#4F46E5] to-[#3730A3] text-white",
  "bg-gradient-to-br from-[#059669] to-[#065F46] text-white",
  "bg-gradient-to-br from-[#E11D48] to-[#9F1239] text-white",
  "bg-gradient-to-br from-[#D97706] to-[#92400E] text-white",
  "bg-gradient-to-br from-[#0284C7] to-[#075985] text-white",
  "bg-gradient-to-br from-[#7C3AED] to-[#4C1D95] text-white",
  "bg-gradient-to-br from-[#EA580C] to-[#9A3412] text-white",
  "bg-gradient-to-br from-[#0891B2] to-[#155E75] text-white",
  "bg-gradient-to-br from-[#C026D3] to-[#86198F] text-white",
  "bg-gradient-to-br from-[#1E293B] to-[#0F172A] text-[#FEF08A]",
] as const;

/**
 * Deterministically maps a student's identity (user ID preferred, falling back
 * to email/name) to one consistent avatar color combination across the entire app.
 */
export function getStudentAvatarColorClass(seed: string): string {
  const normalized = seed.trim().toLowerCase() || "qoncepto-student";
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = (hash >>> 0) % AVATAR_COLOR_PALETTE.length;
  return AVATAR_COLOR_PALETTE[index];
}
