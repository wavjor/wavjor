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
