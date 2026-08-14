import type {
  DeployableCapitalContext,
  DeployableCapitalFreshness,
  DeployableCapitalReasonCode,
  DeployableCapitalSourceType,
} from "@/features/deployable-capital/types";

/**
 * Cash / Deployable Capital V1 — the ONE place raw user-entered capital
 * fields become the normalized `DeployableCapitalContext`. Pure, zero I/O,
 * deterministic — same inputs always produce the same output (Phase 4).
 */

export const DEPLOYABLE_CAPITAL_CONTEXT_VERSION = 1;

/** Phase 9 — a centralized, deterministic policy rather than an invented-per-caller TTL. Under 60 days: full confidence. 60-180 days: still usable but downgraded. 180+: stale — never auto-zeroed, only the status/confidence degrades. */
const FRESH_MAX_DAYS = 60;
const AGING_MAX_DAYS = 180;
const MS_PER_DAY = 86_400_000;

function classifyFreshness(updatedAt: string | null, now: string): DeployableCapitalFreshness {
  if (!updatedAt) return "FRESH";
  const ageDays = (new Date(now).getTime() - new Date(updatedAt).getTime()) / MS_PER_DAY;
  if (ageDays < FRESH_MAX_DAYS) return "FRESH";
  if (ageDays < AGING_MAX_DAYS) return "AGING";
  return "STALE";
}

/** Phase 6/21 — what a user can currently enter in Settings. Simplest safe model: one deployable amount, OR a total+reserved pair Wavjor can safely derive it from. */
export type RawDeployableCapitalInput = {
  /** Explicit "how much do you want Wavjor to treat as available" figure, if the user entered it directly. */
  amount: number | null;
  /** Optional broader context; only used to DERIVE `deployableCapital` when `amount` itself is absent (Phase 21/54). */
  totalCash: number | null;
  reservedCash: number | null;
  /** `null` -> defaults to `"USD"` (Phase 10). */
  currency: string | null;
  updatedAt: string | null;
};

/**
 * Phase 3 — priority order: (1) an explicit user-entered amount, (2) a safe
 * total-minus-reserved derivation when BOTH components are present, (3)
 * honest `PARTIAL`/`UNKNOWN` otherwise. NEVER infers from portfolio value,
 * monthly contribution, or investable-capital range (Phase 3/22/23) —
 * those simply aren't inputs to this function at all.
 */
export function buildDeployableCapitalContext(
  raw: RawDeployableCapitalInput,
  now: string,
): DeployableCapitalContext {
  const currency = raw.currency ?? "USD";
  const reasonCodes: DeployableCapitalReasonCode[] = [];

  let deployableCapital: number | null = null;
  let source: DeployableCapitalSourceType = "UNKNOWN";
  let candidateKnown = false;

  if (raw.amount !== null) {
    deployableCapital = Math.max(0, raw.amount);
    source = "USER_ENTERED";
    candidateKnown = true;
    reasonCodes.push("explicit-amount");
  } else if (raw.totalCash !== null && raw.reservedCash !== null) {
    // Fixture I — $10k total, $4k reserved -> $6k is the only current
    // deployable figure (Phase 54).
    deployableCapital = Math.max(0, raw.totalCash - raw.reservedCash);
    source = "USER_ENTERED";
    candidateKnown = true;
    reasonCodes.push("derived-from-total-minus-reserved");
  } else if (raw.totalCash !== null || raw.reservedCash !== null) {
    // Only one of the pair was given — cannot safely derive a deployable
    // figure without guessing the other half (Phase 3: "do not infer").
    source = "DERIVED_PARTIAL";
    reasonCodes.push("partial-capital-fields");
  } else {
    reasonCodes.push("no-capital-data");
  }

  if (!candidateKnown) {
    return {
      status: source === "DERIVED_PARTIAL" ? "PARTIAL" : "UNKNOWN",
      totalCash: raw.totalCash,
      reservedCash: raw.reservedCash,
      deployableCapital: null,
      source,
      sourceConfidence: "LOW",
      updatedAt: raw.updatedAt,
      currency,
      freshness: "FRESH",
      reasonCodes,
      version: DEPLOYABLE_CAPITAL_CONTEXT_VERSION,
    };
  }

  const freshness = classifyFreshness(raw.updatedAt, now);
  if (freshness === "STALE") reasonCodes.push("capital-context-stale");

  return {
    // Phase 9 — a stale figure degrades the top-level status (so callers
    // can treat it with caution) without ever zeroing the real number.
    status: freshness === "STALE" ? "STALE" : "KNOWN",
    totalCash: raw.totalCash,
    reservedCash: raw.reservedCash,
    deployableCapital,
    source,
    sourceConfidence: freshness === "FRESH" ? "HIGH" : freshness === "AGING" ? "MEDIUM" : "LOW",
    updatedAt: raw.updatedAt,
    currency,
    freshness,
    reasonCodes,
    version: DEPLOYABLE_CAPITAL_CONTEXT_VERSION,
  };
}

/**
 * Phase 18 — the tri-state signal Human Action feasibility gates actually
 * read. `null` (unknown) is NEVER treated as "has capital" (matching the
 * existing `HumanActionPersonalContext.hasDeployableCapital` contract) but
 * is also never treated as `false` — the whole point of this phase is to
 * stop conflating "never confirmed" with "confirmed zero" (Phase 41).
 * `STALE` still resolves to a real true/false off the last-known figure —
 * only `UNKNOWN`/`PARTIAL` (no usable figure at all) resolve to `null`.
 */
export function hasDeployableCapitalFrom(context: DeployableCapitalContext): boolean | null {
  if (context.deployableCapital === null) return null;
  return context.deployableCapital > 0;
}
