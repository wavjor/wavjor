import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AccountDeletionAuditEntry, AccountDeletionState, PendingAccountDeletion } from "@/features/account-deletion/types";

const MAX_BOUNDED_ROWS = 500;

/**
 * Account Deletion V1 — all Supabase I/O. Request/cancel go through the
 * caller's own RLS-scoped client (self-row-only, same discipline as every
 * other Settings action); the `account_deletion_audit` writes go through
 * the service-role client since that table grants no client insert policy
 * at all (every value written there is server-derived, never client-
 * supplied — same shape as `increment_fmp_usage()`'s privileged write
 * triggered by ordinary user activity).
 */

export async function getAccountDeletionState(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<AccountDeletionState> {
  const { data, error } = await supabase
    .from("profiles")
    .select("deletion_status, deletion_requested_at, deletion_effective_at, deletion_cancelled_at")
    .eq("id", userId)
    .single();
  if (error) throw new Error(`profiles getAccountDeletionState failed: ${error.message}`);
  return {
    status: data.deletion_status,
    requestedAt: data.deletion_requested_at,
    effectiveAt: data.deletion_effective_at,
    cancelledAt: data.deletion_cancelled_at,
  };
}

export async function requestDeletion(
  supabase: SupabaseClient<Database>,
  params: { userId: string; email: string; requestedAt: string; effectiveAt: string },
): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update({
      deletion_status: "pending_deletion",
      deletion_requested_at: params.requestedAt,
      deletion_effective_at: params.effectiveAt,
      deletion_cancelled_at: null,
    })
    .eq("id", params.userId);
  if (error) throw new Error(`profiles requestDeletion failed: ${error.message}`);

  const adminClient = createAdminClient();
  const { error: auditError } = await adminClient.from("account_deletion_audit").insert({
    user_id: params.userId,
    email: params.email,
    requested_at: params.requestedAt,
    effective_at: params.effectiveAt,
  });
  if (auditError) throw new Error(`account_deletion_audit insert failed: ${auditError.message}`);
}

export async function cancelDeletion(
  supabase: SupabaseClient<Database>,
  params: { userId: string; cancelledAt: string },
): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update({ deletion_status: "active", deletion_cancelled_at: params.cancelledAt })
    .eq("id", params.userId);
  if (error) throw new Error(`profiles cancelDeletion failed: ${error.message}`);

  const adminClient = createAdminClient();
  // Latest still-open audit row for this user (deleted_at/cancelled_at both
  // null) — the one this cancellation applies to.
  const { data: openEntry } = await adminClient
    .from("account_deletion_audit")
    .select("id")
    .eq("user_id", params.userId)
    .is("cancelled_at", null)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (openEntry) {
    const { error: auditError } = await adminClient
      .from("account_deletion_audit")
      .update({ cancelled_at: params.cancelledAt })
      .eq("id", openEntry.id);
    if (auditError) throw new Error(`account_deletion_audit cancel update failed: ${auditError.message}`);
  }
}

// ---------------------------------------------------------------------------
// Admin-only reads/writes (service-role, gated by requirePanelAdmin() in actions.ts)
// ---------------------------------------------------------------------------

export async function listPendingDeletions(): Promise<PendingAccountDeletion[]> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("profiles")
    .select("id, full_name, deletion_requested_at, deletion_effective_at")
    .eq("deletion_status", "pending_deletion")
    .order("deletion_effective_at", { ascending: true })
    .limit(MAX_BOUNDED_ROWS);
  if (error) throw new Error(`profiles listPendingDeletions failed: ${error.message}`);

  const rows = data ?? [];
  const results: PendingAccountDeletion[] = [];
  for (const row of rows) {
    const { data: authUser } = await adminClient.auth.admin.getUserById(row.id);
    results.push({
      userId: row.id,
      email: authUser?.user?.email ?? "unknown",
      fullName: row.full_name,
      requestedAt: row.deletion_requested_at ?? "",
      effectiveAt: row.deletion_effective_at ?? "",
    });
  }
  return results;
}

export async function listAuditHistory(): Promise<AccountDeletionAuditEntry[]> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("account_deletion_audit")
    .select("user_id, email, requested_at, effective_at, cancelled_at, deleted_at")
    .order("created_at", { ascending: false })
    .limit(MAX_BOUNDED_ROWS);
  if (error) throw new Error(`account_deletion_audit listAuditHistory failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    userId: row.user_id,
    email: row.email,
    requestedAt: row.requested_at,
    effectiveAt: row.effective_at,
    cancelledAt: row.cancelled_at,
    deletedAt: row.deleted_at,
  }));
}

export type CleanupRunResult = { processedUserIds: string[]; errors: { userId: string; message: string }[] };

/**
 * The actual, irreversible cleanup step — deliberately only ever invoked
 * by an explicit admin action (`actions.ts`'s `runAccountDeletionCleanup`),
 * never by a cron job in this pass. Deleting the auth user cascades to
 * every FK-linked owned table (see this module's own doc comment) in one
 * DB-enforced operation.
 */
export async function runCleanupForDueUsers(now: string): Promise<CleanupRunResult> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("profiles")
    .select("id")
    .eq("deletion_status", "pending_deletion")
    .lte("deletion_effective_at", now)
    .limit(MAX_BOUNDED_ROWS);
  if (error) throw new Error(`profiles runCleanupForDueUsers query failed: ${error.message}`);

  const result: CleanupRunResult = { processedUserIds: [], errors: [] };
  for (const row of data ?? []) {
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(row.id);
    if (deleteError) {
      result.errors.push({ userId: row.id, message: deleteError.message });
      continue;
    }
    result.processedUserIds.push(row.id);
    // Best-effort — the user (and their profile) are already gone; this
    // just closes out the durable audit row that survives them.
    await adminClient
      .from("account_deletion_audit")
      .update({ deleted_at: now })
      .eq("user_id", row.id)
      .is("deleted_at", null);
  }
  return result;
}
