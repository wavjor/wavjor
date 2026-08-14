/**
 * Full Portfolio Protection V1 — the deterministic gate that answers "has
 * this OWNED position gone too long without a real protective
 * re-evaluation, regardless of whether its price moved?"
 *
 * Radar/Signal's existing heavy-work gate (`cheap-watch.ts`'s
 * `isHeavyWorkWarranted`) only fires on meaningful PRICE movement — a
 * flat-price position with deteriorating news/evidence/thesis can otherwise
 * go stale indefinitely (Radar = attention; this module is coverage, never
 * the same thing — see the phase's own framing). This is a SECOND,
 * independent reason to warrant the heavy stack, additive to the price
 * gate (see `stage-plan.ts`'s `protectionStale` param) — it never
 * replaces or weakens the price gate, and it never runs its own
 * scanner/engine: it only decides WHETHER the existing, unmodified
 * Fusion → Signal → Radar → Decision Tracking pipeline should run this
 * tick, exactly like `bootstrap` already does for context changes.
 *
 * The freshness ceiling deliberately reuses `priority.ts`'s
 * `EVIDENCE_STALE_AT_HOURS` (72h) — the engines' OWN existing "evidence is
 * stale" threshold, mirrored there for scheduling priority — rather than
 * inventing a new number. A position whose last protective decision is
 * older than the engines' own staleness bar is unambiguously overdue,
 * with no new domain judgment call required.
 */

export const PROTECTION_FRESHNESS_MAX_HOURS = 72;

export type OwnedSnapshotAge = {
  symbol: string;
  /** `DecisionSnapshot.observedAt` — the last time this owned symbol's protective decision was actually (re-)computed, not merely checked. */
  observedAt: string;
};

export type ProtectionFreshnessResult = {
  stale: boolean;
  staleSymbols: string[];
  reasons: string[];
};

export function evaluateProtectionFreshness(params: {
  ownedSnapshots: OwnedSnapshotAge[];
  ownedSymbols: string[];
  evaluatedAt: string;
  maxAgeHours?: number;
}): ProtectionFreshnessResult {
  const maxAgeHours = params.maxAgeHours ?? PROTECTION_FRESHNESS_MAX_HOURS;
  const evaluatedMs = Date.parse(params.evaluatedAt);
  if (Number.isNaN(evaluatedMs)) {
    return { stale: false, staleSymbols: [], reasons: ["protection:unparseable-evaluated-at"] };
  }

  const snapshotBySymbol = new Map(
    params.ownedSnapshots.map((entry) => [entry.symbol.toUpperCase(), entry]),
  );
  const staleSymbols: string[] = [];

  for (const rawSymbol of params.ownedSymbols) {
    const symbol = rawSymbol.toUpperCase();
    const snapshot = snapshotBySymbol.get(symbol);
    if (!snapshot) {
      // NO_DECISION_LINEAGE — an owned holding with no protective decision
      // ever recorded is unambiguously overdue, never silently skipped.
      staleSymbols.push(symbol);
      continue;
    }
    const observedMs = Date.parse(snapshot.observedAt);
    if (Number.isNaN(observedMs)) {
      staleSymbols.push(symbol);
      continue;
    }
    const ageHours = (evaluatedMs - observedMs) / (1000 * 60 * 60);
    if (ageHours >= maxAgeHours) {
      staleSymbols.push(symbol);
    }
  }

  staleSymbols.sort();
  return {
    stale: staleSymbols.length > 0,
    staleSymbols,
    reasons:
      staleSymbols.length > 0
        ? [`protection:stale-symbols=${staleSymbols.join(",")}`]
        : ["protection:all-owned-positions-fresh"],
  };
}
