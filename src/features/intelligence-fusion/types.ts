import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { MarketFactWindow } from "@/features/market-intelligence/types";
import type {
  FinancialEventDirection,
  FinancialEventNovelty,
} from "@/features/event-intelligence/types";

/**
 * Phase 5H — the bounded, provider-neutral Intelligence Fusion contract.
 * Fusion groups the already-built 5B–5G outputs (facts, events, macro,
 * sector classifications, relationship graph, evaluator signals) into a
 * SMALL number of coherent `FusedSituation`s — one per REAL situation —
 * preserving every supporting fact, every tension, and every uncertainty.
 *
 * Structural guarantees, by construction:
 * - Zero provider calls, zero LLM: this feature imports types and pure
 *   already-built data only. No prose is generated — every human-facing
 *   string is a reason code / structured key, never a polished sentence.
 * - No causal claims: `FusionAssociation` has no "CAUSED_BY" value at all
 *   — an event co-occurring with a price move is `CO_OCCURRING`, and the
 *   situation carries an explicit `causality-not-established` uncertainty
 *   reason. Causal evidence remains Research's job.
 * - Personalization changes relevance, never truth: `relevance` is the
 *   ONLY user-dependent field; every other field is computed with zero
 *   knowledge of holdings/watchlist (see `builder.ts`/`scoring.ts`).
 */

/**
 * V1 situation taxonomy — the smallest set that clusters by REAL situation.
 * PORTFOLIO_RISK / OPPORTUNITY from the phase's candidate list are
 * deliberately absent: those concepts are already owned by the 12 existing
 * evaluators + Brain findings (`portfolio-health`, `concentration`,
 * `emerging-opportunity`, ...) — duplicating them here would create the
 * exact competing-taxonomy problem Fusion exists to prevent. CROSS_DOMAIN
 * is not a type either: cross-domain-ness is a property (evidence-family
 * diversity, see `FusedSituation.evidence`), not a bucket.
 */
export type FusedSituationType =
  "COMPANY_EVENT" | "ASSET_MOVE" | "SECTOR_MOVE" | "MARKET_MOVE" | "MACRO_SHIFT" | "UNKNOWN";

/** Maps 1:1 from 5F's `SectorMoveClassification` (`COMPANY_SPECIFIC`→`COMPANY_SPECIFIC`, `SECTOR_ALIGNED`→`SECTOR_LEVEL`, `MARKET_ALIGNED`→`MARKET_LEVEL`, `MIXED`→`MIXED`, `UNKNOWN`→`UNKNOWN`) — 5F remains the single source of truth for scope; Fusion NEVER recomputes market-vs-sector logic (see `taxonomy.ts`'s `scopeFromMoveClassification`). */
export type FusedSituationScope =
  "COMPANY_SPECIFIC" | "SECTOR_LEVEL" | "MARKET_LEVEL" | "MIXED" | "UNKNOWN";

/**
 * Which upstream family a piece of evidence came from — SOURCE FAMILY
 * DIVERSITY (distinct families), not raw fact count, is what confidence
 * rewards (see `scoring.ts`). `"volume"` (Market Intelligence V2 Phase 2) is
 * deliberately its own family rather than folded into `"market"`: volume
 * confirms or contradicts a price move along a genuinely independent axis
 * (participation, not direction), so a price-momentum fact and a volume
 * fact should each count once toward diversity — treating them as the same
 * family would under-credit real corroboration; treating five momentum
 * windows as five families would over-credit a single price series (see
 * `evidence.ts`'s `evidenceFromMarketFact` for the exact split).
 */
export type FusionEvidenceFamily =
  "market" | "volume" | "company" | "event" | "macro" | "sector" | "relationship" | "signal";

/**
 * How a piece of evidence relates to its situation. Deliberately NO causal
 * value exists in this vocabulary — that absence is the structural
 * enforcement of Fusion Rule #2 ("facts do not become causes"):
 * - `CONFIRMED_RELATIONSHIP`: the link is itself a deterministic upstream
 *   fact (the anchoring event/classification, a 5C membership, a 5G edge).
 *   Confirms the RELATIONSHIP exists — never that anything caused anything.
 * - `CO_OCCURRING`: present in the same situation window (an event and a
 *   price move on the same asset) with causality explicitly NOT
 *   established.
 * - `CONTEXT_ONLY`: background enrichment (macro facts, company
 *   fundamentals, evaluator signals) — informative, never load-bearing for
 *   the situation's truth.
 */
export type FusionAssociation = "CONFIRMED_RELATIONSHIP" | "CO_OCCURRING" | "CONTEXT_ONLY";

export type FusedEvidence = {
  /** The upstream fact/event/edge/signal id — full traceability, never a copied payload. */
  refId: string;
  family: FusionEvidenceFamily;
  association: FusionAssociation;
  /** The source's own directional read where it deterministically has one (event direction, sign of a return) — `null` where the source is non-directional. Never inferred. */
  direction: FinancialEventDirection | null;
  /** A structured, machine-readable key (e.g. `"sector:move-classification=COMPANY_SPECIFIC"`, `"market:momentum:5D=-4.2"`) — reason-code style, deliberately not prose. */
  summaryKey: string;
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
};

/**
 * Smallest useful tension vocabulary (Fusion Rule #3). A conflict records
 * that evidence does not align — it NEVER claims one source is false.
 * - `DIRECTION_MISMATCH`: e.g. a NEGATIVE-direction event co-occurring
 *   with a positive price move — both stay, price reality is never
 *   "corrected".
 * - `SCOPE_MISMATCH`: 5F classified the move MIXED (asset diverged from
 *   sector AND sector diverged from market) — the scope evidence itself
 *   disagrees.
 * - `TIME_MISMATCH`: an associated event whose own novelty is not NEW —
 *   its timing relative to the current move is uncertain.
 * - `EVIDENCE_GAP`: evidence that would be expected is absent (a
 *   company-specific divergence with no explanatory event) — missing data
 *   as explicit uncertainty, never negative evidence.
 */
export type FusionConflictType =
  "DIRECTION_MISMATCH" | "SCOPE_MISMATCH" | "TIME_MISMATCH" | "EVIDENCE_GAP";

export type FusionConflict = {
  type: FusionConflictType;
  /** The evidence refIds in tension (may be empty for EVIDENCE_GAP — the gap IS the absence). */
  evidenceRefIds: string[];
  /** Machine-readable, e.g. `"event-direction-vs-move-direction"` — never prose. */
  reasonCode: string;
};

/** Objective importance — computed with ZERO personal input (see `scoring.ts`). Reuses the engine's existing HIGH/MEDIUM/LOW band vocabulary (`PriorityBand` minus SUPPRESS — a situation not worth emitting simply isn't emitted). */
export type FusionImportance = {
  /** 0-100, deterministic. */
  score: number;
  band: "HIGH" | "MEDIUM" | "LOW";
  /** Every scoring rule that fired, e.g. `"base:company-event-materiality=HIGH"`, `"bonus:cross-domain-alignment"`. */
  reasons: string[];
};

/** Deterministic, reason-coded confidence — never an arbitrary AI score. Rewards distinct LIVE evidence FAMILIES (diversity), never raw fact count; simulated evidence and same-family duplicates add nothing (see `scoring.ts`). */
export type FusionConfidence = {
  /** 0-100, deterministic, clamped. */
  score: number;
  reasons: string[];
};

/**
 * The ONLY user-dependent block on a situation. `GENERAL` = a market/
 * sector/macro-scoped situation that touches no owned asset but the user
 * has a portfolio at all; `NONE` = no personal connection whatsoever.
 * `maxAffectedWeightPercent` is relevance metadata copied from the user's
 * real holdings — it NEVER feeds importance/confidence/materiality (tested).
 */
export type FusionRelevance = {
  tier: "HOLDING" | "WATCHLIST" | "GENERAL" | "NONE";
  /** e.g. `"affects-held-asset:AAPL"`, `"market-wide-context"`. */
  reasons: string[];
  /** Largest portfolio weight among affected held assets — `null` when none are held. */
  maxAffectedWeightPercent: number | null;
};

/**
 * Deterministic "would Research help?" marker (never auto-triggered):
 * - `RECOMMENDED`: a company-specific divergence with no explanatory event
 *   (an EVIDENCE_GAP on the one question Research exists to answer).
 * - `OPTIONAL`: an associated event whose causality is unestablished, or a
 *   direction mismatch worth investigating.
 * - `NONE`: routine aligned moves, standalone context.
 */
export type FusionResearchNeed = "NONE" | "OPTIONAL" | "RECOMMENDED";

export type FusedSituation = {
  /** Deterministic and stable: `fus:<type>:<subjectKey>` — same real situation always produces the same id regardless of input order. */
  id: string;
  situationType: FusedSituationType;
  /** The canonical subject key (`asset:AAPL:event:<id>`, `asset:AAPL:movement:5D`, `sector:technology:movement:20D`, `macro:CPI_YOY:2026-07-01`, ...) — the cross-engine dedup identity. */
  subjectKey: string;
  /** Uppercase ticker of the single primary asset, when the situation has one — `null` for sector/market/macro situations. */
  primaryEntity: string | null;
  /** Uppercase, sorted, deduped. */
  affectedAssets: string[];
  scope: FusedSituationScope;
  /** The ANCHOR's own direction (event direction, or sign of the anchoring move) — a DIRECTION_MISMATCH conflict never overrides it (Fusion Rule #5). Reuses 5D's direction vocabulary. */
  direction: FinancialEventDirection;
  /** The anchor window for movement-anchored situations; `null` for event/macro anchors. */
  window: MarketFactWindow | null;
  importance: FusionImportance;
  confidence: FusionConfidence;
  /** Always `"UNKNOWN"` in V1 — no upstream family carries a real horizon yet, and Fusion never guesses (Rule #14). */
  timeHorizon: "IMMEDIATE" | "SHORT_TERM" | "LONG_TERM" | "UNKNOWN";
  /** Reused verbatim from the anchoring event for COMPANY_EVENT situations; `UNKNOWN` everywhere else — cross-domain novelty needs persistence that deliberately doesn't exist yet (Rule #15). */
  novelty: FinancialEventNovelty;
  relevance: FusionRelevance;
  evidence: FusedEvidence[];
  /** Convenience id lists split by upstream family — always subsets of `evidence[].refId`. */
  supportingFactIds: string[];
  supportingEventIds: string[];
  supportingRelationshipEdgeIds: string[];
  supportingSignalIds: string[];
  conflicts: FusionConflict[];
  /** Machine-readable, e.g. `"causality-not-established"`, `"no-explanatory-event"`, `"movement-direction-unavailable"`. */
  uncertaintyReasons: string[];
  researchNeed: FusionResearchNeed;
  observedAt: string;
  /** The anchor's own effective time where it has one (event `effectiveAt`, macro `effectiveAt`); `observedAt` for movement anchors. */
  effectiveAt: string;
  /** Fail-closed on the ANCHOR: a situation whose anchoring evidence is simulated is simulated, full stop. Attached simulated evidence stays individually flagged and contributes nothing to confidence, but does not taint an independently-live core (Rule #13). */
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
};

/**
 * Phase 5 audit fix — global source-availability metadata, computed from
 * EVERY situation `buildFusedSituationsResult()` builds BEFORE its own
 * `MAX_FUSED_SITUATIONS` truncation (see `builder.ts`). Exists so a
 * downstream honesty check (Ask Wavjor's `deriveDataLimitations()`) can
 * answer "does live event/macro evidence exist anywhere this run?" without
 * being fooled by importance-ranking truncation dropping the one situation
 * that happened to carry it. Both flags require `!isSimulated` evidence —
 * same fail-closed discipline as every other simulation check in this
 * feature.
 */
export type FusionAvailabilityMeta = {
  hasVerifiedLiveEventEvidence: boolean;
  /** True when at least one (possibly simulated) event evidence item exists anywhere this run — lets a caller distinguish "no event data at all" from "only illustrative sample event data" even after `hasVerifiedLiveEventEvidence` is `false`. */
  hasSimulatedEventEvidence: boolean;
  hasMacroEvidence: boolean;
};

export type FusedSituationsResult = {
  situations: FusedSituation[];
  meta: FusionAvailabilityMeta;
};
