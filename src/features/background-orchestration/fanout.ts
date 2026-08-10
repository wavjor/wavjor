import {
  buildIdempotencyKey,
  buildSharedChangeKey,
  changeFingerprint,
  normalizeSymbols,
} from "@/features/background-orchestration/idempotency";
import { isHeavyWorkWarranted } from "@/features/background-orchestration/cheap-watch";
import type {
  AffectedUser,
  CheapWatchOutcome,
  OrchestrationJob,
  OrchestrationJobStatus,
  SharedChange,
  UserAssetAffinity,
} from "@/features/background-orchestration/types";

/**
 * Fanout — the shared-truth → affected-users boundary. A shared change is
 * computed ONCE (one `SharedChange` identity); affinity matching then
 * selects ONLY users who own/watch a changed symbol, and each of their
 * jobs carries the same `sharedChangeKey` reference — never a per-user
 * refetch or recomputation of the shared truth. Unrelated users are never
 * targeted.
 *
 * V1 does not brute-force the whole user base: the `AffinityProvider`
 * contract queries user→asset affinity BY SYMBOL (backed by the existing
 * `watchlist_items` / `portfolio_holdings` tables; the orchestration
 * migration adds the symbol-first indexes this lookup needs at scale).
 */

/** Answers "which users care about these symbols?" — the only user-universe query fanout ever makes. */
export interface AffinityProvider {
  listAffinitiesForSymbols(symbols: string[]): Promise<UserAssetAffinity[]>;
}

export function createInMemoryAffinityProvider(rows: UserAssetAffinity[]): AffinityProvider {
  return {
    async listAffinitiesForSymbols(symbols) {
      const wanted = new Set(normalizeSymbols(symbols));
      return rows.filter((row) => wanted.has(row.symbol.toUpperCase()));
    },
  };
}

/** The symbols whose change genuinely warrants user attention this run. */
export function changedSymbolsWarrantingFanout(outcome: CheapWatchOutcome): string[] {
  return outcome.symbolChanges
    .filter((change) => isHeavyWorkWarranted(change.changeClass))
    .map((change) => change.symbol)
    .sort();
}

export function buildSharedChange(
  outcome: CheapWatchOutcome,
  evaluatedAt: string,
): SharedChange | null {
  const sharedChangeKey = buildSharedChangeKey(outcome, evaluatedAt);
  if (!sharedChangeKey) return null;
  return {
    sharedChangeKey,
    symbols: changedSymbolsWarrantingFanout(outcome),
    overallClass: outcome.overallClass,
    evaluatedAt,
  };
}

/** Pure, deterministic affinity match: only users with affinity to a CHANGED symbol; sorted output; duplicates collapsed. */
export function findAffectedUsers(
  changedSymbols: string[],
  affinities: UserAssetAffinity[],
): AffectedUser[] {
  const wanted = new Set(normalizeSymbols(changedSymbols));
  const byUser = new Map<string, { symbols: Set<string>; kinds: Set<"owned" | "watchlist"> }>();
  for (const affinity of affinities) {
    const symbol = affinity.symbol.toUpperCase();
    if (!wanted.has(symbol)) continue;
    const entry = byUser.get(affinity.userId) ?? {
      symbols: new Set<string>(),
      kinds: new Set<"owned" | "watchlist">(),
    };
    entry.symbols.add(symbol);
    entry.kinds.add(affinity.kind);
    byUser.set(affinity.userId, entry);
  }
  return Array.from(byUser.entries())
    .map(([userId, entry]) => ({
      userId,
      symbols: Array.from(entry.symbols).sort(),
      kinds: Array.from(entry.kinds).sort() as ("owned" | "watchlist")[],
    }))
    .sort((a, b) => a.userId.localeCompare(b.userId));
}

/**
 * One USER_EVALUATION job per affected user, all referencing the SAME
 * shared change identity. Job identity includes the change fingerprint, so
 * a genuinely new shared change mints new user work while re-detections of
 * the identical change dedupe.
 */
export function buildUserEvaluationJobs(params: {
  sharedChange: SharedChange;
  outcome: CheapWatchOutcome;
  affectedUsers: AffectedUser[];
  evaluatedAt: string;
  priority: number;
  /** `PENDING` by default; a caller without a wired user pipeline enqueues `DEFERRED` (honest "awaiting wiring" state, never a job doomed to fail). */
  status?: OrchestrationJobStatus;
}): OrchestrationJob[] {
  const fingerprint = changeFingerprint(params.outcome);
  const jobs: OrchestrationJob[] = [];
  for (const user of params.affectedUsers) {
    const jobId = buildIdempotencyKey({
      jobType: "USER_EVALUATION",
      scopeKind: "user",
      userId: user.userId,
      symbols: user.symbols,
      evaluatedAt: params.evaluatedAt,
      changeFingerprint: fingerprint,
    });
    if (!jobId) continue;
    jobs.push({
      jobId,
      idempotencyKey: jobId,
      jobType: "USER_EVALUATION",
      scopeKind: "user",
      userId: user.userId,
      symbols: user.symbols,
      priority: params.priority,
      reasonCodes: [
        `fanout:shared-change=${params.sharedChange.sharedChangeKey}`,
        ...user.kinds.map((kind) => `fanout:affinity-${kind}`),
      ],
      sharedChangeKey: params.sharedChange.sharedChangeKey,
      triggerReason: "CHANGE_DRIVEN",
      dueAt: params.evaluatedAt,
      status: params.status ?? "PENDING",
      attemptCount: 0,
      leaseOwner: null,
      leaseExpiresAt: null,
      createdAt: params.evaluatedAt,
      updatedAt: params.evaluatedAt,
    });
  }
  return jobs;
}
