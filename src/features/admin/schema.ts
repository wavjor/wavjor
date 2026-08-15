import { z } from "zod";

// The full real admin_role enum (see the Phase 1 migration) — 'support' and
// 'billing_admin' genuinely exist in the DB even though the ticket that
// asked for this panel only mentioned user/admin/super_admin; null means
// "no staff role" (a plain user).
export const adminRoleSchema = z
  .enum(["support", "billing_admin", "admin", "super_admin"])
  .nullable();

export const subscriptionPlanSchema = z.enum(["free", "pro", "enterprise"]);

export const profileStatusSchema = z.enum(["active", "suspended"]);

export const updateUserRoleSchema = z.object({
  userId: z.string().uuid(),
  adminRole: adminRoleSchema,
});

export const updateUserPlanSchema = z.object({
  userId: z.string().uuid(),
  plan: subscriptionPlanSchema,
});

export const updateUserStatusSchema = z.object({
  userId: z.string().uuid(),
  status: profileStatusSchema,
});

// Analytics/Release Control V1 (Phase 18) — the write side of the existing
// feature_flags table / evaluator.ts. `key` is a stable, once-created
// identifier (not renamed here); everything else is editable.
export const upsertFeatureFlagSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1, "Key is required.")
    .max(100)
    .regex(/^[a-z0-9_]+$/, "Use lowercase letters, numbers, and underscores only."),
  description: z.string().trim().max(500).optional(),
  isEnabled: z.boolean(),
  rolloutPercentage: z.number().int().min(0).max(100),
  targetPlans: z.array(z.enum(["free", "pro", "enterprise"])),
  targetUserIds: z.array(z.string().uuid()),
});
