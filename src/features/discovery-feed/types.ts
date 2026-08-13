import type { DecisionGuidanceAction, SetupQualityBand } from "@/features/decision-guidance/types";
import type { RelevanceClass, RiskAlignment } from "@/features/personal-relevance/types";
import type { RadarSituationRecord, RadarSituationType } from "@/features/radar-engine/types";
import type { ThesisState } from "@/features/thesis-lifecycle/types";

/**
 * Market Intelligence V2 Phase 8 — Cross-Candidate Ranking + Discovery
 * Feed. Ranks the already-computed `RadarSituationRecord[]` output of
 * Phases 4-6 (thesis, personal relevance, decision guidance) — never a
 * second, independent scoring model, and never mutates any situation's own
 * truth fields.
 *
 * GLOBAL RANK reads ONLY `decisionGuidance.setupQuality.score` (Phase 6,
 * itself computed with zero personal input) — by construction it can never
 * contain user-specific bias. PERSONAL RANK reads
 * `decisionGuidance.actionConfidence.score` (Phase 6, which already
 * combines Setup Quality with `personalRelevance`/risk/horizon) — reused
 * verbatim, not re-derived. A record whose Decision Guidance layer never
 * ran (`decisionGuidance` absent/null) gets `globalRank`/`personalRank:
 * null` rather than a fabricated rank — it still appears in the feed
 * (`queryDiscoveryFeed` never drops it), just unranked.
 *
 * KNOWN DEFERRAL: Phase 7's `GlobalCandidateState` (the Shared Scanner's
 * own output) does not yet flow through Cause Attribution / Thesis
 * Lifecycle / Personal Relevance / Decision Guidance into a
 * `RadarSituationRecord` — that integration is explicitly out of this
 * phase's scope (see `FINAL_V2_REPORT.md`'s deferrals). This ranking/feed
 * layer ranks whatever `RadarSituationRecord`s already exist today; it
 * does not itself run the Global Scanner or convert its candidates.
 */

export type GlobalRankedEntry = {
  radarSituationId: string;
  /** 1-based; `null` when the record has no computed Setup Quality to rank by. */
  globalRank: number | null;
  globalScore: number | null;
};

export type PersonalRankedEntry = {
  radarSituationId: string;
  personalRank: number | null;
  personalScore: number | null;
};

/** A situation plus its two INDEPENDENT rank numbers — presentation metadata, never folded back into the situation's own fields. */
export type RankedSituation = {
  situation: RadarSituationRecord;
  globalRank: number | null;
  globalScore: number | null;
  personalRank: number | null;
  personalScore: number | null;
};

export type DiscoveryFeedFilter = {
  situationType?: RadarSituationType;
  thesisState?: ThesisState;
  action?: DecisionGuidanceAction;
  /**
   * A single class, or (Opportunities Page V1's "FOR YOU" scope, which
   * means `DIRECTLY_AFFECTS_YOU` OR `RELEVANT_TO_YOU`) an array of classes
   * matched as an OR — never a second relevance model, just a membership
   * check against the same `RelevanceClass` Personal Relevance already
   * computed.
   */
  relevanceClass?: RelevanceClass | RelevanceClass[];
  riskAlignment?: RiskAlignment;
  setupQualityBand?: SetupQualityBand;
};

/**
 * `SETUP_QUALITY`/`ACTION_CONFIDENCE`/`CONFIRMATION` (Opportunities Page V1)
 * are NOT new ranking formulas — they reorder by a single dimension of the
 * SAME already-computed scores `RANKING` blends (`globalScore`/
 * `personalScore`, see `ranking.ts`), or by the Thesis Lifecycle's own
 * `confirmationScore` — never a value invented by this presentation layer.
 */
export type DiscoveryFeedSort =
  | "RANKING"
  | "LATEST"
  | "SETUP_QUALITY"
  | "ACTION_CONFIDENCE"
  | "CONFIRMATION";

/** Bounded page size — never an arbitrary per-category quota; the SAME cap applies uniformly across every situationType/relevanceClass. */
export const DISCOVERY_FEED_DEFAULT_LIMIT = 20;
export const DISCOVERY_FEED_MAX_LIMIT = 50;

export type DiscoveryFeedQuery = {
  sort?: DiscoveryFeedSort;
  filter?: DiscoveryFeedFilter;
  /** Opaque — callers must treat this as an unparsed token (see `query.ts`'s `encodeCursor`/`decodeCursor`). `null`/absent starts from the first page. */
  cursor?: string | null;
  /** Clamped to `[1, DISCOVERY_FEED_MAX_LIMIT]`; defaults to `DISCOVERY_FEED_DEFAULT_LIMIT`. */
  limit?: number;
};

export type DiscoveryFeedPage = {
  items: RankedSituation[];
  /** `null` when this is the last page. */
  nextCursor: string | null;
  /** Count AFTER filtering, BEFORE pagination — "all qualifying intelligence remains accessible," never hidden behind a truncated top-N. */
  totalMatching: number;
};
