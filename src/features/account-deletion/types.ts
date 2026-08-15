import type { AccountDeletionStatus } from "@/types/database.types";

export type { AccountDeletionStatus };

/**
 * Account Deletion V1 (Pre-Phase-31 completion pass) — the read model
 * `getAccountDeletionStatus()` returns to Settings. Mirrors `profiles`'
 * new columns verbatim, never a recomputed/derived shape.
 */
export type AccountDeletionState = {
  status: AccountDeletionStatus;
  requestedAt: string | null;
  effectiveAt: string | null;
  cancelledAt: string | null;
};

/** Admin-visible row — one per user currently `pending_deletion`, ordered by how soon they're due. */
export type PendingAccountDeletion = {
  userId: string;
  email: string;
  fullName: string | null;
  requestedAt: string;
  effectiveAt: string;
};

/** A completed/audited deletion event — survives the underlying user's actual removal. */
export type AccountDeletionAuditEntry = {
  userId: string;
  email: string;
  requestedAt: string;
  effectiveAt: string;
  cancelledAt: string | null;
  deletedAt: string | null;
};
