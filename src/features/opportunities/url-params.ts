import type { DecisionGuidanceAction, SetupQualityBand } from "@/features/decision-guidance/types";
import type { RiskAlignment } from "@/features/personal-relevance/types";
import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { OpportunityScope, OpportunitySort } from "@/features/opportunities/types";

/**
 * The one place `/opportunities`'s URL query-param strings (Phase 28) are
 * translated to/from real domain values — both `page.tsx` (Server
 * Component, decodes) and `opportunity-filters.tsx` (Client Component,
 * encodes when pushing a new URL) import this, so the two can never drift.
 * Unrecognized/malformed values fail closed to the honest default rather
 * than throwing — a tampered or stale URL never crashes the page.
 */

export type OpportunitiesUrlState = {
  scope: OpportunityScope;
  sort: OpportunitySort;
  thesis: ThesisState | null;
  action: DecisionGuidanceAction | null;
  risk: RiskAlignment | null;
  quality: SetupQualityBand | null;
  cursor: string | null;
};

const SCOPE_PARAM: Record<string, OpportunityScope> = {
  all: "ALL",
  "for-you": "FOR_YOU",
  broader: "BROADER",
  "market-wide": "MARKET_WIDE",
};
const SCOPE_TO_PARAM: Record<OpportunityScope, string> = {
  ALL: "all",
  FOR_YOU: "for-you",
  BROADER: "broader",
  MARKET_WIDE: "market-wide",
};

const SORT_PARAM: Record<string, OpportunitySort> = {
  important: "RANKING",
  setup: "SETUP_QUALITY",
  confidence: "ACTION_CONFIDENCE",
  newest: "LATEST",
  confirmation: "CONFIRMATION",
};
const SORT_TO_PARAM: Record<OpportunitySort, string> = {
  RANKING: "important",
  SETUP_QUALITY: "setup",
  ACTION_CONFIDENCE: "confidence",
  LATEST: "newest",
  CONFIRMATION: "confirmation",
};

const THESIS_PARAM: Record<string, ThesisState> = {
  "early-setup": "EARLY_SETUP",
  confirming: "CONFIRMING",
  confirmed: "CONFIRMED",
  weakening: "WEAKENING",
};
const THESIS_TO_PARAM: Record<ThesisState, string> = {
  EARLY_SETUP: "early-setup",
  CONFIRMING: "confirming",
  CONFIRMED: "confirmed",
  WEAKENING: "weakening",
  INVALIDATED: "invalidated",
  RESOLVED: "resolved",
};

const ACTION_PARAM: Record<string, DecisionGuidanceAction> = {
  monitor: "MONITOR",
  investigate: "INVESTIGATE",
  "wait-for-confirmation": "WAIT_FOR_CONFIRMATION",
  "review-position": "REVIEW_POSITION",
  "review-risk": "REVIEW_RISK",
  "no-action": "NO_ACTION",
};
const ACTION_TO_PARAM: Record<DecisionGuidanceAction, string> = {
  MONITOR: "monitor",
  INVESTIGATE: "investigate",
  WAIT_FOR_CONFIRMATION: "wait-for-confirmation",
  REVIEW_POSITION: "review-position",
  REVIEW_RISK: "review-risk",
  NO_ACTION: "no-action",
};

const RISK_PARAM: Record<string, RiskAlignment> = {
  aligned: "ALIGNED",
  "not-aligned": "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
  unknown: "UNKNOWN",
};
const RISK_TO_PARAM: Record<RiskAlignment, string> = {
  ALIGNED: "aligned",
  NOT_ALIGNED_WITH_YOUR_RISK_PROFILE: "not-aligned",
  UNKNOWN: "unknown",
};

const QUALITY_PARAM: Record<string, SetupQualityBand> = {
  exceptional: "EXCEPTIONAL",
  "high-quality": "HIGH_QUALITY",
  "early-setup": "EARLY_SETUP",
  watching: "WATCHING",
  ignore: "IGNORE",
};
const QUALITY_TO_PARAM: Record<SetupQualityBand, string> = {
  EXCEPTIONAL: "exceptional",
  HIGH_QUALITY: "high-quality",
  EARLY_SETUP: "early-setup",
  WATCHING: "watching",
  IGNORE: "ignore",
};

export type OpportunitiesSearchParams = {
  scope?: string;
  sort?: string;
  thesis?: string;
  action?: string;
  risk?: string;
  quality?: string;
  cursor?: string;
};

export function parseOpportunitiesUrlState(params: OpportunitiesSearchParams): OpportunitiesUrlState {
  return {
    scope: (params.scope && SCOPE_PARAM[params.scope]) || "ALL",
    sort: (params.sort && SORT_PARAM[params.sort]) || "RANKING",
    thesis: (params.thesis && THESIS_PARAM[params.thesis]) || null,
    action: (params.action && ACTION_PARAM[params.action]) || null,
    risk: (params.risk && RISK_PARAM[params.risk]) || null,
    quality: (params.quality && QUALITY_PARAM[params.quality]) || null,
    cursor: params.cursor ?? null,
  };
}

/** Builds the `?scope=...&sort=...` query string for a state patch, omitting defaults/nulls and ALWAYS dropping `cursor` (changing any filter/sort/scope starts back at page 1). */
export function buildOpportunitiesUrl(
  base: OpportunitiesUrlState,
  patch: Partial<Omit<OpportunitiesUrlState, "cursor">> & { cursor?: string | null },
): string {
  const next: OpportunitiesUrlState = { ...base, ...patch, cursor: patch.cursor ?? null };
  const searchParams = new URLSearchParams();
  if (next.scope !== "ALL") searchParams.set("scope", SCOPE_TO_PARAM[next.scope]);
  if (next.sort !== "RANKING") searchParams.set("sort", SORT_TO_PARAM[next.sort]);
  if (next.thesis) searchParams.set("thesis", THESIS_TO_PARAM[next.thesis]);
  if (next.action) searchParams.set("action", ACTION_TO_PARAM[next.action]);
  if (next.risk) searchParams.set("risk", RISK_TO_PARAM[next.risk]);
  if (next.quality) searchParams.set("quality", QUALITY_TO_PARAM[next.quality]);
  if (next.cursor) searchParams.set("cursor", next.cursor);
  const query = searchParams.toString();
  return query ? `/opportunities?${query}` : "/opportunities";
}
