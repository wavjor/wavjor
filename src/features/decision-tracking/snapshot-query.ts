import "server-only";
import { getDecisionTrackingRepository } from "@/features/decision-tracking/persistence";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";

/**
 * Production Decision Consistency Fix Phase 25 — the ONE reusable batch
 * read every surface that needs "the current persisted Human Action for
 * this user's symbols" should call, instead of each recomputing
 * independently or issuing its own per-card query (Phase 26: no N+1). One
 * query, keyed by symbol for O(1) per-record lookup downstream.
 *
 * Best-effort by design (never throws): a read failure degrades to an
 * empty map, the same "no canonical data available — fall back to live
 * recompute" discipline `dashboard-query.ts`'s own loader already applies.
 */
export async function getLatestDecisionSnapshotsForUser(userId: string): Promise<Map<string, DecisionSnapshot>> {
  try {
    const repository = await getDecisionTrackingRepository();
    const snapshots = await repository.listSnapshotsForUser(userId);
    return new Map(snapshots.map((snapshot) => [snapshot.symbol, snapshot]));
  } catch (error) {
    console.error(
      "[decision-tracking/snapshot-query] loading latest decision snapshots failed — degrading to empty (safe fallback)",
      error,
    );
    return new Map();
  }
}
