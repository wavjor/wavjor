"use server";

import { revalidatePath } from "next/cache";
import { requirePanelAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  updateUserPlanSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
} from "@/features/admin/schema";

/**
 * Granting/revoking a staff role is the most privilege-sensitive action in
 * this panel — restricted to super_admin only, not plain 'admin' (an
 * 'admin' editing other admins'/each other's roles is a common
 * self/peer-escalation vector). Self-role-changes are blocked outright so
 * nobody can accidentally lock themselves out of the panel. Writes go
 * through the service-role client (bypasses RLS) since there's no
 * staff-write RLS policy on `profiles` — authorization is fully enforced
 * here, in application code, before the write ever reaches the DB. See the
 * `profiles_guard_self_update` trigger (Phase 7 migration) for the
 * belt-and-suspenders DB-level backstop against a direct RLS self-update
 * bypassing this action entirely.
 */
export async function updateUserRole(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = updateUserRoleSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const admin = await requirePanelAdmin();
  if (admin.adminRole !== "super_admin") {
    return { error: "Only super admins can change staff roles." };
  }
  if (parsed.data.userId === admin.userId) {
    return { error: "You cannot change your own role." };
  }

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("profiles")
    .update({ admin_role: parsed.data.adminRole })
    .eq("id", parsed.data.userId);
  if (error) {
    return { error: error.message };
  }

  revalidatePath("/admin/users");
  return { success: true };
}

export async function updateUserPlan(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = updateUserPlanSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  await requirePanelAdmin();

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("profiles")
    .update({ plan: parsed.data.plan })
    .eq("id", parsed.data.userId);
  if (error) {
    return { error: error.message };
  }

  revalidatePath("/admin/users");
  return { success: true };
}

export async function updateUserStatus(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = updateUserStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const admin = await requirePanelAdmin();
  if (parsed.data.userId === admin.userId && parsed.data.status === "suspended") {
    return { error: "You cannot suspend your own account." };
  }

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("profiles")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.userId);
  if (error) {
    return { error: error.message };
  }

  revalidatePath("/admin/users");
  return { success: true };
}
