import { z } from "zod";

export const updateProfileSchema = z.object({
  fullName: z.string().min(2, "Enter your full name.").max(100),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z
  .object({
    newPassword: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match.",
    path: ["confirmPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const updateSecurityPreferencesSchema = z.object({
  twoFactorEnabled: z.boolean(),
  emailAlertsAi: z.boolean(),
  alertPreferences: z.record(z.string(), z.boolean()),
});
export type UpdateSecurityPreferencesInput = z.infer<typeof updateSecurityPreferencesSchema>;

// Market Intelligence V2 Phase 5 — feeds src/features/personal-relevance.
export const updateRiskProfileSchema = z.object({
  riskProfile: z.enum(["CONSERVATIVE", "BALANCED", "AGGRESSIVE"]),
  investmentHorizon: z.enum(["SHORT_TERM", "SWING", "MEDIUM_TERM", "LONG_TERM"]),
});
export type UpdateRiskProfileInput = z.infer<typeof updateRiskProfileSchema>;
