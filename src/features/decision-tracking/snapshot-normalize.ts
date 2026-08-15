import type { DecisionSnapshot } from "@/features/decision-tracking/types";

/**
 * P0 hotfix (2026-08-15) — `decision_snapshots.payload` is the authoritative
 * verbatim record (`repository.ts`'s own doc comment), read back with an
 * unchecked `as DecisionSnapshot` cast. That was safe only as long as every
 * row in the table was written by the CURRENT `DecisionSnapshot` shape.
 * Production has real `version: 1` rows persisted before "Production
 * Decision Consistency Fix" added `reason`/`watchNext`/`supportingReasons`/
 * `cautionReasons`/`criticalOverrideApplied`/`decisionBasis`/
 * `hasDeployableCapital` to the schema — those rows' JSON simply doesn't
 * have those keys. `buildHumanActionPresentationFromSnapshot()`
 * (`decision-tracking/presentation.ts`) copies `snapshot.watchNext`/
 * `.supportingReasons`/`.cautionReasons` straight into
 * `HumanActionPresentation`, and `opportunity-card.tsx` /
 * `radar-intelligence-drawer.tsx` both read `.length` on those fields
 * unguarded (correctly — the type says they're always arrays) — for one of
 * these legacy rows, `watchNext` is `undefined` at runtime, and
 * `undefined.length` throws `TypeError: Cannot read properties of
 * undefined (reading 'length')`, taking down the whole Opportunities feed
 * client-side render (and any Dashboard/Radar card reading the same stale
 * snapshot for that symbol).
 *
 * Fix is at the correct boundary — the repository read, the one place raw
 * DB payload becomes a trusted `DecisionSnapshot` — not scattered optional
 * chaining at every render site: every array field is required by contract,
 * so a legacy row missing one is normalized to the empty array (never
 * fabricating fake reasons/watch-next text), not treated as "genuinely
 * optional." `decisionBasis` defaults to `"MIXED"` — the one value that
 * doesn't claim to know a basis this legacy row never recorded.
 */
export function normalizeDecisionSnapshotPayload(raw: unknown): DecisionSnapshot {
  const payload = raw as Partial<DecisionSnapshot>;
  return {
    ...payload,
    reason: payload.reason ?? "",
    watchNext: Array.isArray(payload.watchNext) ? payload.watchNext : [],
    supportingReasons: Array.isArray(payload.supportingReasons) ? payload.supportingReasons : [],
    cautionReasons: Array.isArray(payload.cautionReasons) ? payload.cautionReasons : [],
    criticalOverrideApplied: payload.criticalOverrideApplied ?? false,
    decisionBasis: payload.decisionBasis ?? "MIXED",
    hasDeployableCapital: payload.hasDeployableCapital ?? null,
    // Opportunities staleness audit Part C — a legacy row predating this
    // field never recorded whether it was a stability hold; `false` is the
    // honest default (never claims a hold that wasn't actually observed).
    stabilityHeld: payload.stabilityHeld ?? false,
    // Research Gap Closure (Pre-Phase-31 pass) — 1 is the only engine
    // version that has ever run in production, so this is an honest
    // backfill for legacy rows, never a guess.
    engineVersion: payload.engineVersion ?? 1,
  } as DecisionSnapshot;
}
