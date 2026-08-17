import {
  MOMENTUM_WINDOWS,
  type MarketFact,
  type MarketFactWindow,
} from "@/features/market-intelligence/types";
import type { CompanyFact } from "@/features/company-intelligence/types";
import type { FinancialEvent, FinancialEventDirection } from "@/features/event-intelligence/types";
import type { MacroFact } from "@/features/macro-intelligence/types";
import type { SectorFact } from "@/features/sector-intelligence/types";
import type { RelationshipGraph } from "@/features/relationship-graph/types";
import { getEdgesByType } from "@/features/relationship-graph/query";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import {
  dedupeAndCapEvidence,
  directionFromValue,
  evidenceFromCompanyFact,
  evidenceFromEdge,
  evidenceFromEvent,
  evidenceFromMacroFact,
  evidenceFromMarketFact,
  evidenceFromSectorFact,
  evidenceFromSignal,
} from "@/features/intelligence-fusion/evidence";
import { detectEventTensions, sortAndCapConflicts } from "@/features/intelligence-fusion/conflicts";
import {
  computeFusionConfidence,
  computeFusionImportance,
  computeFusionRelevance,
  computeResearchNeed,
} from "@/features/intelligence-fusion/scoring";
import {
  MACRO_CONTEXT_PRIORITY,
  RELEVANT_COMPANY_FACTS_BY_EVENT_TYPE,
  scopeFromMoveClassification,
} from "@/features/intelligence-fusion/taxonomy";
import type {
  FusedEvidence,
  FusedSituation,
  FusedSituationScope,
  FusedSituationsResult,
  FusedSituationType,
  FusionAvailabilityMeta,
  FusionConflict,
} from "@/features/intelligence-fusion/types";

/**
 * Phase 5H Fusion Builder — the ONE place `FusedSituation`s are produced.
 * Pure, deterministic, in-memory: consumes the already-built 5B–5G outputs
 * plus the already-computed evaluator signals, performs ZERO provider/
 * network calls (imports are types, pure helpers, and the 5G query layer
 * only), and generates zero prose — every string is a reason code.
 *
 * Clustering strategy (Fusion Rule #1 — one real situation once):
 * - Every 5D `FinancialEvent` anchors ONE COMPANY_EVENT situation (5D has
 *   already clustered articles per real situation; two genuinely different
 *   events — an earnings report and a lawsuit — stay two situations).
 * - An asset's classified move anchors ONE ASSET_MOVE situation per asset
 *   (shortest classified window is the anchor) — UNLESS exactly one LIVE
 *   event affects that asset, in which case the movement evidence is
 *   ABSORBED into that event's situation (the phase's canonical example:
 *   move + sector-relative + classification + event = ONE AAPL situation).
 *   With several events, attribution is ambiguous — the move stays its own
 *   situation with each event linked CO_OCCURRING (false separation is
 *   preferred over a wrong merge).
 * - One SECTOR_MOVE per sector the 5G graph says diverged from the market;
 *   one MARKET_MOVE when 5F classified any asset MARKET_ALIGNED; one
 *   MACRO_SHIFT per macro fact whose own trend/regime indicates a real
 *   shift (STABLE/no-trend facts are context, not situations).
 *
 * Complexity: one O(F) indexing pass per family (maps keyed by
 * asset/sector/type/window), then bounded per-situation lookups — no
 * cross-family O(F²) scan anywhere; the only pairwise work is per-asset
 * event matching over already-bounded sets.
 */

// ---------------------------------------------------------------------------
// Bounds — all deterministic, reported in the phase report
// ---------------------------------------------------------------------------

export const MAX_FUSED_SITUATIONS = 12;
export const MAX_EVIDENCE_PER_SITUATION = 12;
export const MAX_EVENTS_PER_ASSET_SITUATION = 3;
export const MAX_COMPANY_FACTS_PER_SITUATION = 4;
export const MAX_MACRO_CONTEXT_FACTS = 3;
export const MAX_SIGNALS_PER_SITUATION = 3;
export const MAX_CONFLICTS_PER_SITUATION = 4;

const WINDOW_ORDER: MarketFactWindow[] = MOMENTUM_WINDOWS.map((entry) => entry.window);

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

/** A structural subset of `IntelligenceFacts` — the service passes the real object; tests pass a minimal literal. `holdings`/`watchlistSymbols` feed ONLY `relevance` (Fusion Rule #8). */
export type FusionFactsInput = {
  marketFacts: MarketFact[];
  companyFacts: CompanyFact[];
  financialEvents: FinancialEvent[];
  macroFacts: MacroFact[];
  sectorFacts: SectorFact[];
  relationshipGraph: RelationshipGraph;
  holdings: { symbol: string; weightPercent: number }[];
  watchlistSymbols: string[];
  generatedAt: string;
};

type MoveClassificationFact = Extract<SectorFact, { factType: "MOVE_CLASSIFICATION" }>;

type FusionIndex = {
  momentumByAssetWindow: Map<string, MarketFact>;
  /** Market Intelligence V2 Phase 2 — the asset's single current-day `VOLUME` fact, when one exists (see `market-intelligence/builder.ts`'s `buildVolumeFact()`). Not window-scoped, so keyed by symbol alone. */
  volumeByAsset: Map<string, MarketFact>;
  classificationsByAsset: Map<string, MoveClassificationFact[]>;
  sectorRelativeByAssetWindow: Map<string, SectorFact>;
  sectorVsMarketBySectorWindow: Map<string, SectorFact>;
  sectorBenchmarkBySectorWindow: Map<string, SectorFact>;
  companyFactByAssetType: Map<string, CompanyFact>;
  liveEventsByAsset: Map<string, FinancialEvent[]>;
  allEventsByAsset: Map<string, FinancialEvent[]>;
  signalsByAsset: Map<string, IntelligenceSignal[]>;
};

function buildIndex(facts: FusionFactsInput, signals: IntelligenceSignal[]): FusionIndex {
  const index: FusionIndex = {
    momentumByAssetWindow: new Map(),
    volumeByAsset: new Map(),
    classificationsByAsset: new Map(),
    sectorRelativeByAssetWindow: new Map(),
    sectorVsMarketBySectorWindow: new Map(),
    sectorBenchmarkBySectorWindow: new Map(),
    companyFactByAssetType: new Map(),
    liveEventsByAsset: new Map(),
    allEventsByAsset: new Map(),
    signalsByAsset: new Map(),
  };

  for (const fact of facts.marketFacts) {
    if (fact.factType === "MOMENTUM" && fact.window) {
      index.momentumByAssetWindow.set(`${fact.assetSymbol}:${fact.window}`, fact);
    }
    if (fact.factType === "VOLUME") {
      index.volumeByAsset.set(fact.assetSymbol, fact);
    }
  }

  for (const fact of facts.sectorFacts) {
    if (fact.factType === "MOVE_CLASSIFICATION" && fact.assetSymbol) {
      const list = index.classificationsByAsset.get(fact.assetSymbol) ?? [];
      list.push(fact);
      index.classificationsByAsset.set(fact.assetSymbol, list);
    }
    if (fact.factType === "SECTOR_RELATIVE_RETURN" && fact.assetSymbol && fact.window) {
      index.sectorRelativeByAssetWindow.set(`${fact.assetSymbol}:${fact.window}`, fact);
    }
    if (fact.factType === "SECTOR_VS_MARKET_RETURN" && fact.window) {
      index.sectorVsMarketBySectorWindow.set(`${fact.sector}:${fact.window}`, fact);
    }
    if (fact.factType === "SECTOR_BENCHMARK_RETURN" && fact.window) {
      index.sectorBenchmarkBySectorWindow.set(`${fact.sector}:${fact.window}`, fact);
    }
  }

  for (const fact of facts.companyFacts) {
    index.companyFactByAssetType.set(`${fact.assetSymbol}:${fact.factType}`, fact);
  }

  for (const event of facts.financialEvents) {
    for (const symbol of event.affectedAssets) {
      const all = index.allEventsByAsset.get(symbol) ?? [];
      all.push(event);
      index.allEventsByAsset.set(symbol, all);
      if (!event.isSimulated) {
        const live = index.liveEventsByAsset.get(symbol) ?? [];
        live.push(event);
        index.liveEventsByAsset.set(symbol, live);
      }
    }
  }
  // Deterministic per-asset event order regardless of input order.
  for (const list of index.allEventsByAsset.values()) list.sort((a, b) => a.id.localeCompare(b.id));
  for (const list of index.liveEventsByAsset.values())
    list.sort((a, b) => a.id.localeCompare(b.id));

  for (const signal of signals) {
    const symbol = signal.entity.symbol;
    if (!symbol) continue;
    const list = index.signalsByAsset.get(symbol) ?? [];
    list.push(signal);
    index.signalsByAsset.set(symbol, list);
  }
  for (const list of index.signalsByAsset.values()) {
    list.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  }

  return index;
}

// ---------------------------------------------------------------------------
// Shared assembly
// ---------------------------------------------------------------------------

/** The asset's anchoring classified move: the SHORTEST window with a non-UNKNOWN 5F classification — deterministic, never input order. `null` when no window classified. */
function anchorClassification(index: FusionIndex, symbol: string): MoveClassificationFact | null {
  const classifications = index.classificationsByAsset.get(symbol);
  if (!classifications) return null;
  for (const window of WINDOW_ORDER) {
    const match = classifications.find(
      (fact) => fact.window === window && fact.value !== "UNKNOWN",
    );
    if (match) return match;
  }
  return null;
}

function attachSignals(index: FusionIndex, symbol: string, evidence: FusedEvidence[]): void {
  const signals = index.signalsByAsset.get(symbol) ?? [];
  for (const signal of signals.slice(0, MAX_SIGNALS_PER_SITUATION)) {
    evidence.push(evidenceFromSignal(signal));
  }
}

type SituationDraft = {
  situationType: FusedSituationType;
  subjectKey: string;
  primaryEntity: string | null;
  affectedAssets: string[];
  scope: FusedSituationScope;
  direction: FinancialEventDirection;
  window: MarketFactWindow | null;
  evidence: FusedEvidence[];
  conflicts: FusionConflict[];
  uncertaintyReasons: string[];
  novelty: FusedSituation["novelty"];
  effectiveAt: string;
  anchorCertainty: "HIGH" | "MODERATE" | "LOW" | null;
  anchorIsSimulated: boolean;
  anchorProvenance: FusedSituation["provenance"];
  eventMateriality: FinancialEvent["materiality"] | null;
  macroRegime: MacroFact["regime"];
  hasCoOccurringEvent: boolean;
};

function finalizeSituation(draft: SituationDraft, facts: FusionFactsInput): FusedSituation {
  const evidence = dedupeAndCapEvidence(draft.evidence, MAX_EVIDENCE_PER_SITUATION);
  const conflicts = sortAndCapConflicts(draft.conflicts, MAX_CONFLICTS_PER_SITUATION);
  const affectedAssets = Array.from(
    new Set(draft.affectedAssets.map((s) => s.toUpperCase())),
  ).sort();

  const confidence = computeFusionConfidence({
    evidence,
    conflicts,
    anchorCertainty: draft.anchorCertainty,
    anchorIsSimulated: draft.anchorIsSimulated,
  });
  const importance = computeFusionImportance({
    situationType: draft.situationType,
    scope: draft.scope,
    eventMateriality: draft.eventMateriality,
    macroRegime: draft.macroRegime,
    evidence,
    conflicts,
    anchorDirection: draft.direction,
  });
  const relevance = computeFusionRelevance({
    affectedAssets,
    situationType: draft.situationType,
    holdings: facts.holdings,
    watchlistSymbols: facts.watchlistSymbols,
  });
  const researchNeed = computeResearchNeed({
    scope: draft.scope,
    conflicts,
    hasCoOccurringEvent: draft.hasCoOccurringEvent,
  });

  const byFamily = (families: FusedEvidence["family"][]): string[] =>
    evidence.filter((item) => families.includes(item.family)).map((item) => item.refId);

  return {
    id: `fus:${draft.situationType.toLowerCase()}:${draft.subjectKey}`,
    situationType: draft.situationType,
    subjectKey: draft.subjectKey,
    primaryEntity: draft.primaryEntity,
    affectedAssets,
    scope: draft.scope,
    direction: draft.direction,
    window: draft.window,
    importance,
    confidence,
    timeHorizon: "UNKNOWN",
    novelty: draft.novelty,
    relevance,
    evidence,
    supportingFactIds: byFamily(["market", "company", "macro", "sector"]),
    supportingEventIds: byFamily(["event"]),
    supportingRelationshipEdgeIds: byFamily(["relationship"]),
    supportingSignalIds: byFamily(["signal"]),
    conflicts,
    uncertaintyReasons: Array.from(new Set(draft.uncertaintyReasons)).sort(),
    researchNeed,
    observedAt: facts.generatedAt,
    effectiveAt: draft.effectiveAt,
    isSimulated: draft.anchorIsSimulated,
    provenance: draft.anchorProvenance,
  };
}

/**
 * Movement evidence for one asset at one window (momentum + sector-relative
 * + classification + tracking edges) — shared by ASSET_MOVE anchoring
 * (`association: "CONFIRMED_RELATIONSHIP"` — the move IS the situation) and
 * COMPANY_EVENT absorption (`association: "CO_OCCURRING"` — the move
 * happened alongside the event, causality never established; Rule #2).
 * Returns the momentum refId so callers can cite it in conflicts.
 */
function collectMovementEvidence(
  index: FusionIndex,
  graph: RelationshipGraph,
  symbol: string,
  classification: MoveClassificationFact,
  association: "CONFIRMED_RELATIONSHIP" | "CO_OCCURRING",
  evidence: FusedEvidence[],
  uncertaintyReasons: string[],
): { moveDirection: FinancialEventDirection; momentumRefId: string | null } {
  const window = classification.window as MarketFactWindow;
  evidence.push(evidenceFromSectorFact(classification, association));

  const momentum = index.momentumByAssetWindow.get(`${symbol}:${window}`);
  let moveDirection: FinancialEventDirection = "UNKNOWN";
  let momentumRefId: string | null = null;
  if (momentum) {
    evidence.push(evidenceFromMarketFact(momentum, association));
    moveDirection = directionFromValue(momentum.value);
    momentumRefId = momentum.id;
  } else {
    uncertaintyReasons.push("movement-direction-unavailable");
  }

  // Market Intelligence V2 Phase 2 — volume confirmation, when available,
  // travels alongside the move it's confirming (never load-bearing for
  // direction — `evidenceFromMarketFact` gives VOLUME facts `direction:
  // null` — but it IS independent-family evidence a later Early Setup/Setup
  // Quality pass can count toward corroboration; see `types.ts`'s
  // `FusionEvidenceFamily` doc comment).
  const volume = index.volumeByAsset.get(symbol);
  if (volume) evidence.push(evidenceFromMarketFact(volume, association));

  const sectorRelative = index.sectorRelativeByAssetWindow.get(`${symbol}:${window}`);
  if (sectorRelative) evidence.push(evidenceFromSectorFact(sectorRelative, association));

  const assetNodeId = `asset:${symbol.toLowerCase()}`;
  for (const type of ["TRACKS_SECTOR", "DIVERGES_FROM_SECTOR"] as const) {
    for (const edge of getEdgesByType(graph, type)) {
      if (edge.from === assetNodeId && edge.window === window) {
        evidence.push(evidenceFromEdge(edge));
      }
    }
  }

  return { moveDirection, momentumRefId };
}

// ---------------------------------------------------------------------------
// The builder
// ---------------------------------------------------------------------------

/**
 * The one entry point most callers should use — same behavior as before
 * (situations only). See `buildFusedSituationsResult()` below for the
 * variant that also exposes pre-truncation source-availability metadata.
 */
export function buildFusedSituations(
  facts: FusionFactsInput,
  signals: IntelligenceSignal[] = [],
): FusedSituation[] {
  return buildFusedSituationsResult(facts, signals).situations;
}

/**
 * Phase 5 audit fix — identical computation to `buildFusedSituations()`
 * (same situations, same order, same `MAX_FUSED_SITUATIONS` cap — strictly
 * additive, never a behavior change for existing callers), but also
 * returns `meta`: source-availability booleans derived from EVERY
 * situation this run built, computed BEFORE the truncation below. See
 * `FusionAvailabilityMeta`'s own doc comment for why this exists.
 */
export function buildFusedSituationsResult(
  facts: FusionFactsInput,
  signals: IntelligenceSignal[] = [],
): FusedSituationsResult {
  const index = buildIndex(facts, signals);
  const graph = facts.relationshipGraph;
  const situations: FusedSituation[] = [];

  // -------------------------------------------------------------------------
  // COMPANY_EVENT — one per 5D event (already one-per-real-situation).
  // -------------------------------------------------------------------------
  const sortedEvents = [...facts.financialEvents].sort((a, b) => a.id.localeCompare(b.id));
  /** Assets whose classified move was absorbed into an event situation — they must NOT also anchor a separate ASSET_MOVE (Rule #1). */
  const absorbedMoveAssets = new Set<string>();

  for (const event of sortedEvents) {
    const primary = event.primaryEntity?.symbol ?? event.affectedAssets[0] ?? null;
    const evidence: FusedEvidence[] = [evidenceFromEvent(event, "CONFIRMED_RELATIONSHIP")];
    const conflicts: FusionConflict[] = [];
    const uncertaintyReasons: string[] = [];
    let scope: FusedSituationScope = "UNKNOWN";
    let window: MarketFactWindow | null = null;
    let hasCoOccurringMove = false;

    // Absorption: the asset's move merges into THIS situation only when the
    // event is LIVE and it is the asset's ONLY live event — otherwise
    // attribution between events would be a guess.
    if (primary && !event.isSimulated) {
      const liveEventsForAsset = index.liveEventsByAsset.get(primary) ?? [];
      const classification = anchorClassification(index, primary);
      if (
        classification &&
        liveEventsForAsset.length === 1 &&
        liveEventsForAsset[0].id === event.id
      ) {
        absorbedMoveAssets.add(primary);
        hasCoOccurringMove = true;
        const { moveDirection, momentumRefId } = collectMovementEvidence(
          index,
          graph,
          primary,
          classification,
          "CO_OCCURRING",
          evidence,
          uncertaintyReasons,
        );
        scope = scopeFromMoveClassification(classification.value);
        window = classification.window;
        uncertaintyReasons.push("event-move-causality-not-established");
        // The movement evidence is CO_OCCURRING with the event, not caused
        // by it — tensions recorded, nothing "corrected" (Rules #2/#5).
        conflicts.push(...detectEventTensions(event, moveDirection, momentumRefId));
        if (classification.value === "MIXED") {
          conflicts.push({
            type: "SCOPE_MISMATCH",
            evidenceRefIds: [classification.id],
            reasonCode: "asset-and-sector-both-diverged",
          });
        }
      }
    }

    // Relevant fundamentals only, per the fixed policy table (Rule #7).
    if (primary) {
      const relevantTypes = RELEVANT_COMPANY_FACTS_BY_EVENT_TYPE[event.eventType] ?? [];
      let attached = 0;
      for (const factType of relevantTypes) {
        if (attached >= MAX_COMPANY_FACTS_PER_SITUATION) break;
        const fact = index.companyFactByAssetType.get(`${primary}:${factType}`);
        if (fact) {
          evidence.push(evidenceFromCompanyFact(fact));
          attached += 1;
        }
      }
      attachSignals(index, primary, evidence);
    }

    // The 5G edges that anchor this event structurally.
    for (const edge of getEdgesByType(graph, "EVENT_AFFECTS_ASSET")) {
      if (edge.sourceRefs.includes(event.id)) evidence.push(evidenceFromEdge(edge));
    }

    situations.push(
      finalizeSituation(
        {
          situationType: "COMPANY_EVENT",
          subjectKey: `asset:${primary ?? "na"}:event:${event.id}`,
          primaryEntity: primary,
          affectedAssets: event.affectedAssets,
          scope,
          direction: event.direction,
          window,
          evidence,
          conflicts,
          uncertaintyReasons,
          novelty: event.novelty,
          effectiveAt: event.effectiveAt ?? facts.generatedAt,
          anchorCertainty: event.confidence,
          anchorIsSimulated: event.isSimulated,
          anchorProvenance: event.provenance,
          eventMateriality: event.materiality,
          macroRegime: null,
          hasCoOccurringEvent: hasCoOccurringMove,
        },
        facts,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // ASSET_MOVE — one per asset with a classified move NOT absorbed above.
  // -------------------------------------------------------------------------
  const movedAssets = Array.from(index.classificationsByAsset.keys()).sort();
  for (const symbol of movedAssets) {
    if (absorbedMoveAssets.has(symbol)) continue;
    const classification = anchorClassification(index, symbol);
    if (!classification) continue;

    const evidence: FusedEvidence[] = [];
    const conflicts: FusionConflict[] = [];
    const uncertaintyReasons: string[] = [];
    const { moveDirection, momentumRefId } = collectMovementEvidence(
      index,
      graph,
      symbol,
      classification,
      "CONFIRMED_RELATIONSHIP",
      evidence,
      uncertaintyReasons,
    );
    const scope = scopeFromMoveClassification(classification.value);

    if (classification.value === "MIXED") {
      conflicts.push({
        type: "SCOPE_MISMATCH",
        evidenceRefIds: [classification.id],
        reasonCode: "asset-and-sector-both-diverged",
      });
    }

    // Every event affecting this asset attaches CO_OCCURRING (bounded) —
    // causality never established; live event absence on a company-specific
    // move is an explicit gap, not negative evidence (Rules #2/#14).
    const events = (index.allEventsByAsset.get(symbol) ?? []).slice(
      0,
      MAX_EVENTS_PER_ASSET_SITUATION,
    );
    for (const event of events) {
      evidence.push(evidenceFromEvent(event, "CO_OCCURRING"));
      uncertaintyReasons.push("event-move-causality-not-established");
      conflicts.push(...detectEventTensions(event, moveDirection, momentumRefId));
    }
    const liveEvents = index.liveEventsByAsset.get(symbol) ?? [];
    if (scope === "COMPANY_SPECIFIC" && liveEvents.length === 0) {
      conflicts.push({
        type: "EVIDENCE_GAP",
        evidenceRefIds: [],
        reasonCode: "company-specific-move-without-explanatory-event",
      });
      uncertaintyReasons.push("no-explanatory-event");
    }

    attachSignals(index, symbol, evidence);

    situations.push(
      finalizeSituation(
        {
          situationType: "ASSET_MOVE",
          subjectKey: `asset:${symbol}:movement:${classification.window}`,
          primaryEntity: symbol,
          affectedAssets: [symbol],
          scope,
          direction: moveDirection,
          window: classification.window,
          evidence,
          conflicts,
          uncertaintyReasons,
          novelty: "UNKNOWN",
          effectiveAt: facts.generatedAt,
          anchorCertainty: null,
          anchorIsSimulated: classification.isSimulated,
          anchorProvenance: classification.provenance,
          eventMateriality: null,
          macroRegime: null,
          hasCoOccurringEvent: events.length > 0,
        },
        facts,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // SECTOR_MOVE — one per sector 5G says diverged from the market.
  // -------------------------------------------------------------------------
  const divergenceEdges = getEdgesByType(graph, "DIVERGES_FROM_MARKET");
  const sectorNodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const divergedSectorNodes = Array.from(new Set(divergenceEdges.map((edge) => edge.from))).sort();

  for (const sectorNodeId of divergedSectorNodes) {
    const sectorNode = sectorNodeById.get(sectorNodeId);
    if (!sectorNode) continue;
    const sectorEdges = divergenceEdges.filter((edge) => edge.from === sectorNodeId);
    const anchorWindow =
      WINDOW_ORDER.find((window) => sectorEdges.some((edge) => edge.window === window)) ?? null;
    if (!anchorWindow) continue;

    const evidence: FusedEvidence[] = [];
    for (const edge of sectorEdges) {
      if (edge.window === anchorWindow) evidence.push(evidenceFromEdge(edge));
    }
    const vsMarket = index.sectorVsMarketBySectorWindow.get(`${sectorNode.key}:${anchorWindow}`);
    if (vsMarket) evidence.push(evidenceFromSectorFact(vsMarket, "CONFIRMED_RELATIONSHIP"));
    const benchmarkReturn = index.sectorBenchmarkBySectorWindow.get(
      `${sectorNode.key}:${anchorWindow}`,
    );
    if (benchmarkReturn) {
      evidence.push(evidenceFromSectorFact(benchmarkReturn, "CONFIRMED_RELATIONSHIP"));
    }

    const memberAssets = getEdgesByType(graph, "BELONGS_TO_SECTOR")
      .filter((edge) => edge.to === sectorNodeId)
      .map((edge) => sectorNodeById.get(edge.from)?.key)
      .filter((key): key is string => Boolean(key));

    situations.push(
      finalizeSituation(
        {
          situationType: "SECTOR_MOVE",
          subjectKey: `sector:${sectorNodeId.replace(/^sector:/, "")}:movement:${anchorWindow}`,
          primaryEntity: null,
          affectedAssets: memberAssets,
          scope: "SECTOR_LEVEL",
          direction: benchmarkReturn
            ? directionFromValue(benchmarkReturn.value as number)
            : "UNKNOWN",
          window: anchorWindow,
          evidence,
          conflicts: [],
          uncertaintyReasons: benchmarkReturn ? [] : ["sector-return-unavailable"],
          novelty: "UNKNOWN",
          effectiveAt: facts.generatedAt,
          anchorCertainty: null,
          anchorIsSimulated: sectorEdges.some(
            (edge) => edge.window === anchorWindow && edge.isSimulated,
          ),
          anchorProvenance: sectorEdges.every(
            (edge) => edge.window !== anchorWindow || edge.provenance === "LIVE",
          )
            ? "LIVE"
            : "FALLBACK",
          eventMateriality: null,
          macroRegime: null,
          hasCoOccurringEvent: false,
        },
        facts,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // MARKET_MOVE — when 5F classified any asset MARKET_ALIGNED. Macro context
  // attaches HERE only (Rule #6), bounded and CONTEXT_ONLY.
  // -------------------------------------------------------------------------
  const marketAlignedFacts: MoveClassificationFact[] = [];
  for (const list of index.classificationsByAsset.values()) {
    for (const fact of list) if (fact.value === "MARKET_ALIGNED") marketAlignedFacts.push(fact);
  }
  if (marketAlignedFacts.length > 0) {
    marketAlignedFacts.sort((a, b) => a.id.localeCompare(b.id));
    const anchorWindow =
      WINDOW_ORDER.find((window) => marketAlignedFacts.some((fact) => fact.window === window)) ??
      marketAlignedFacts[0].window;
    const marketNode = graph.nodes.find((node) => node.kind === "MARKET") ?? null;
    const marketKey = marketNode?.key ?? "MARKET";

    const evidence: FusedEvidence[] = [];
    const alignedAssets: string[] = [];
    for (const fact of marketAlignedFacts) {
      if (fact.assetSymbol) alignedAssets.push(fact.assetSymbol);
      evidence.push(evidenceFromSectorFact(fact, "CONFIRMED_RELATIONSHIP"));
    }
    for (const edge of getEdgesByType(graph, "TRACKS_MARKET")) {
      if (edge.window === anchorWindow) evidence.push(evidenceFromEdge(edge));
    }

    // Bounded macro context: facts with a real shift signal (regime, then
    // trend) first, then the fixed policy order — CONTEXT_ONLY, never a
    // causal attachment.
    const macroRank = new Map(MACRO_CONTEXT_PRIORITY.map((type, rank) => [type, rank]));
    const macroContext = [...facts.macroFacts]
      .sort((a, b) => {
        const shiftRank = (fact: MacroFact): number =>
          fact.regime !== null ? 0 : fact.trend !== null && fact.trend !== "STABLE" ? 1 : 2;
        return (
          shiftRank(a) - shiftRank(b) ||
          (macroRank.get(a.factType) ?? 99) - (macroRank.get(b.factType) ?? 99)
        );
      })
      .slice(0, MAX_MACRO_CONTEXT_FACTS);
    for (const fact of macroContext) evidence.push(evidenceFromMacroFact(fact, "CONTEXT_ONLY"));

    situations.push(
      finalizeSituation(
        {
          situationType: "MARKET_MOVE",
          subjectKey: `market:${marketKey}:movement:${anchorWindow}`,
          primaryEntity: null,
          affectedAssets: alignedAssets,
          scope: "MARKET_LEVEL",
          // The market benchmark's own return isn't a fact family V1 carries
          // — no directional claim is fabricated for it (Rule #14).
          direction: "UNKNOWN",
          window: anchorWindow,
          evidence,
          conflicts: [],
          uncertaintyReasons: ["market-benchmark-direction-unavailable"],
          novelty: "UNKNOWN",
          effectiveAt: facts.generatedAt,
          anchorCertainty: null,
          anchorIsSimulated: false,
          anchorProvenance: "LIVE",
          eventMateriality: null,
          macroRegime: null,
          hasCoOccurringEvent: false,
        },
        facts,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // MACRO_SHIFT — one per macro fact whose OWN trend/regime marks a real
  // shift. Level-only facts are context, not situations.
  // -------------------------------------------------------------------------
  const shiftedMacroFacts = facts.macroFacts
    .filter(
      (fact) => (fact.trend !== null && fact.trend !== "STABLE") || fact.regime === "INVERTED",
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const fact of shiftedMacroFacts) {
    situations.push(
      finalizeSituation(
        {
          situationType: "MACRO_SHIFT",
          subjectKey: `macro:${fact.factType}:${fact.period}`,
          primaryEntity: null,
          affectedAssets: [],
          // Economy-wide by definition of the anchor — not a recomputed
          // move attribution.
          scope: "MARKET_LEVEL",
          // A macro shift carries its own trend vocabulary upstream; Fusion
          // asserts no market direction from it (no predictions).
          direction: "UNKNOWN",
          window: null,
          evidence: [evidenceFromMacroFact(fact, "CONFIRMED_RELATIONSHIP")],
          conflicts: [],
          uncertaintyReasons: [],
          novelty: "UNKNOWN",
          effectiveAt: fact.effectiveAt,
          anchorCertainty: null,
          anchorIsSimulated: fact.isSimulated,
          anchorProvenance: fact.provenance,
          eventMateriality: null,
          macroRegime: fact.regime,
          hasCoOccurringEvent: false,
        },
        facts,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // Global source-availability metadata — computed from the FULL `situations`
  // array, before the truncation below, so it can never be fooled by a
  // live-evidence-carrying situation getting ranked out of the top
  // `MAX_FUSED_SITUATIONS`.
  // -------------------------------------------------------------------------
  const meta: FusionAvailabilityMeta = {
    hasVerifiedLiveEventEvidence: situations.some((situation) =>
      situation.evidence.some((item) => item.family === "event" && !item.isSimulated),
    ),
    hasSimulatedEventEvidence: situations.some((situation) =>
      situation.evidence.some((item) => item.family === "event" && item.isSimulated),
    ),
    hasMacroEvidence: situations.some((situation) =>
      situation.evidence.some((item) => item.family === "macro" && !item.isSimulated),
    ),
  };

  // -------------------------------------------------------------------------
  // Final deterministic selection: objective importance first, id tie-break.
  // -------------------------------------------------------------------------
  const rankedSituations = situations
    .sort((a, b) => b.importance.score - a.importance.score || a.id.localeCompare(b.id))
    .slice(0, MAX_FUSED_SITUATIONS);

  return { situations: rankedSituations, meta };
}
