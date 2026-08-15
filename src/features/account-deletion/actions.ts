"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { requirePanelAdmin } from "@/lib/admin/guard";
import { requestAccountDeletionSchema } from "@/features/account-deletion/schema";
import { computeDeletionEffectiveAt, isConfirmationEmailValid } from "@/features/account-deletion/service";
import {
  cancelDeletion,
  getAccountDeletionState,
  listAuditHistory,
  listPendingDeletions,
  requestDeletion,
  runCleanupForDueUsers,
} from "@/features/account-deletion/repository";
import type { AccountDeletionAuditEntry, AccountDeletionState, PendingAccountDeletion } from "@/features/account-deletion/types";

/**
 * Account Deletion V1 — user-facing actions. Dev-preview has no real row to
 * mutate, so every action here returns an honest "not available in
 * preview" error rather than pretending to succeed (unlike most Settings
 * actions, which no-op-success under preview — deletion is exactly the
 * kind of action that must never silently pretend).
 */

export async function getAccountDeletionStatus(): Promise<
  { error: string } | { success: true; state: AccountDeletionState }
> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return { error: isPreview ? "Account deletion isn't available in preview mode." : "Not authenticated." };
  }
  const state = await getAccountDeletionState(supabase, user.id);
  return { success: true, state };
}

export async function requestAccountDeletion(
  input: unknown,
): Promise<{ error: string } | { success: true; effectiveAt: string }> {
  const parsed = requestAccountDeletionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return { error: isPreview ? "Account deletion isn't available in preview mode." : "Not authenticated." };
  }
  if (!user.email || !isConfirmationEmailValid(parsed.data.confirmEmail, user.email)) {
    return { error: "The email you typed doesn't match your account email." };
  }

  const current = await getAccountDeletionState(supabase, user.id);
  if (current.status === "pending_deletion") {
    return { error: "Deletion is already pending for this account." };
  }

  const requestedAt = new Date().toISOString();
  const effectiveAt = computeDeletionEffectiveAt(requestedAt);
  await requestDeletion(supabase, { userId: user.id, email: user.email, requestedAt, effectiveAt });

  revalidatePath("/settings/profile");
  return { success: true, effectiveAt };
}

export async function cancelAccountDeletion(): Promise<{ error: string } | { success: true }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return { error: isPreview ? "Account deletion isn't available in preview mode." : "Not authenticated." };
  }

  const current = await getAccountDeletionState(supabase, user.id);
  if (current.status !== "pending_deletion") {
    return { error: "There is no pending deletion to cancel." };
  }

  await cancelDeletion(supabase, { userId: user.id, cancelledAt: new Date().toISOString() });

  revalidatePath("/settings/profile");
  return { success: true };
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export async function getAccountDeletionAdminOverview(): Promise<{
  pending: PendingAccountDeletion[];
  history: AccountDeletionAuditEntry[];
}> {
  await requirePanelAdmin();
  const [pending, history] = await Promise.all([listPendingDeletions(), listAuditHistory()]);
  return { pending, history };
}

/**
 * The one, deliberately manual trigger for real deletion — restricted to
 * super_admin (same bar as every other identity-destroying admin action in
 * this codebase). Processes every account whose grace period has already
 * elapsed; a quiet system with nobody due simply processes zero rows.
 */
export async function runAccountDeletionCleanup(): Promise<
  { error: string } | { success: true; processedCount: number; errorCount: number }
> {
  const admin = await requirePanelAdmin();
  if (admin.adminRole !== "super_admin") {
    return { error: "Only super admins can run account deletion cleanup." };
  }

  const result = await runCleanupForDueUsers(new Date().toISOString());
  revalidatePath("/admin");
  return { success: true, processedCount: result.processedUserIds.length, errorCount: result.errors.length };
}
