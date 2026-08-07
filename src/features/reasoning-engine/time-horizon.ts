import type { EvidenceItem, ResearchHypothesisCategory } from "@/features/research-engine/types";
import type { Freshness, TimeHorizonBucket } from "@/features/reasoning-engine/types";

/**
 * Time-Horizon Separation (Phase 4A.1). A fixed, declared per-category
 * mapping — same "never chosen independently per finding" discipline as
 * `intelligence-engine/brain/decision-engine.ts`'s `interruptionLevelFor()`
 * — refined only by a category-specific evidence-age override, never by
 * evidence content/text.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const DEFAULT_HORIZON: Record<ResearchHypothesisCategory, TimeHorizonBucket> = {
  "technical-liquidity-movement": "IMMEDIATE",
  "unexplained-movement": "IMMEDIATE",
  "earnings-related-event": "SHORT_TERM",
  "company-specific-event": "SHORT_TERM",
  "sector-movement": "MEDIUM_TERM",
  "broad-market-movement": "MEDIUM_TERM",
  "macro-event": "MEDIUM_TERM",
};

/** Beyond this many days, a company-specific claim is no longer treated as short-term breaking news. */
const COMPANY_SPECIFIC_AGE_OVERRIDE_DAYS = 7;
/** Beyond this many days, a macro claim graduates from medium-term to long-term. */
const MACRO_AGE_OVERRIDE_DAYS = 30;

const HORIZON_ORDER: Record<TimeHorizonBucket, number> = {
  IMMEDIATE: 0,
  SHORT_TERM: 1,
  MEDIUM_TERM: 2,
  LONG_TERM: 3,
};

/** Age in days, using `publishedAt` when known, falling back to `retrievedAt` (always present) — never negative even if `now` predates the evidence's own timestamp. */
export function evidenceAgeDays(evidence: EvidenceItem, now: string): number {
  const observedAt = evidence.publishedAt ?? evidence.retrievedAt;
  const ageMs = Date.parse(now) - Date.parse(observedAt);
  return Math.max(0, ageMs / MS_PER_DAY);
}

/** The fixed per-category horizon, refined by the category's own age override — never derived from evidence content. */
export function horizonForCategory(
  category: ResearchHypothesisCategory,
  ageDays: number,
): TimeHorizonBucket {
  if (category === "company-specific-event" && ageDays > COMPANY_SPECIFIC_AGE_OVERRIDE_DAYS) {
    return "MEDIUM_TERM";
  }
  if (category === "macro-event" && ageDays > MACRO_AGE_OVERRIDE_DAYS) {
    return "LONG_TERM";
  }
  return DEFAULT_HORIZON[category];
}

const FRESHNESS_CURRENT_MAX_DAYS = 3;
const FRESHNESS_AGING_MAX_DAYS = 14;

/**
 * Reflects the freshest (minimum-age) item in `evidenceItems` — one
 * genuinely current source is enough to call a hypothesis's evidence
 * "current," even if older corroborating items also exist. An empty list is
 * `STALE` — there is nothing fresh to point to.
 */
export function computeFreshness(evidenceItems: EvidenceItem[], now: string): Freshness {
  if (evidenceItems.length === 0) return "STALE";
  const minAge = Math.min(...evidenceItems.map((item) => evidenceAgeDays(item, now)));
  if (minAge <= FRESHNESS_CURRENT_MAX_DAYS) return "CURRENT";
  if (minAge <= FRESHNESS_AGING_MAX_DAYS) return "AGING";
  return "STALE";
}

/** The dominant horizon across a set of per-evidence horizons — the SHORTEST (most immediate) bucket wins ties, never an arbitrary/majority pick that could understate urgency. */
function dominantHorizon(buckets: TimeHorizonBucket[]): TimeHorizonBucket {
  return buckets.reduce((shortest, bucket) =>
    HORIZON_ORDER[bucket] < HORIZON_ORDER[shortest] ? bucket : shortest,
  );
}

export type TimeHorizonAssessmentInput = {
  category: ResearchHypothesisCategory;
  supportingEvidenceIds: string[];
  evidenceById: Map<string, EvidenceItem>;
  now: string;
};

export type TimeHorizonAssessmentResult = {
  horizon: TimeHorizonBucket;
  mismatch: boolean;
  freshness: Freshness;
};

/**
 * Assesses one hypothesis's time horizon from its own supporting evidence
 * only — never mixes evidence across hypotheses. `mismatch: true` whenever
 * supporting evidence spans more than one horizon bucket (e.g. an immediate
 * price item combined with a medium-term macro item asserted as one cause);
 * the reported `horizon` is still the dominant bucket, but a mismatched
 * hypothesis must not be treated as one clean time-scale claim by any
 * caller.
 */
export function assessTimeHorizon(input: TimeHorizonAssessmentInput): TimeHorizonAssessmentResult {
  const items = input.supportingEvidenceIds
    .map((evidenceId) => input.evidenceById.get(evidenceId))
    .filter((item): item is EvidenceItem => item !== undefined);

  if (items.length === 0) {
    return { horizon: DEFAULT_HORIZON[input.category], mismatch: false, freshness: "STALE" };
  }

  const buckets = items.map((item) =>
    horizonForCategory(input.category, evidenceAgeDays(item, input.now)),
  );
  const distinctBuckets = new Set(buckets);

  return {
    horizon: dominantHorizon(buckets),
    mismatch: distinctBuckets.size > 1,
    freshness: computeFreshness(items, input.now),
  };
}
