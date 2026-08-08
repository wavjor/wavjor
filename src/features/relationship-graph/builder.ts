import type { CompanyFact } from "@/features/company-intelligence/types";
import type { FinancialEvent } from "@/features/event-intelligence/types";
import type { MacroFact } from "@/features/macro-intelligence/types";
import type { MarketFact, MarketFactWindow } from "@/features/market-intelligence/types";
import type { SectorFact } from "@/features/sector-intelligence/types";
import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type {
  RelationshipEdge,
  RelationshipEdgeType,
  RelationshipGraph,
  RelationshipNode,
  RelationshipNodeKind,
} from "@/features/relationship-graph/types";

/**
 * Phase 5G Relationship Graph Builder — the ONE place the graph is
 * constructed. Pure, deterministic, in-memory, ZERO provider/network calls
 * (this module imports no fetching code at all — its only imports are
 * types): every node/edge is a structural restatement of an already-built
 * 5B–5F fact/event, fed in by `fact-builder.ts` exactly once per request.
 * Nothing here recomputes a return, re-classifies a move, re-resolves an
 * entity, or infers causality — facts remain facts; this module only says
 * which entities they connect and cites them (`sourceRefs`).
 *
 * Expected complexity (documented per the phase spec):
 * - Node/edge building: O(F) over the total fact/event count — one linear
 *   pass per fact family.
 * - Peer generation: O(A²) pairs over A = assets with real CompanyFact
 *   taxonomy — structurally bounded upstream by
 *   `MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT` (5), so at most 10 pairs; the
 *   quadratic is over the enriched universe, never over all holdings and
 *   never over the market.
 * - Dedup: O(1) per node/edge via Map keyed by deterministic id.
 * - Final ordering: O((N+E) log(N+E)) sorts.
 * No O(N³) anywhere.
 */

// ---------------------------------------------------------------------------
// Bounds — deterministic caps, never random truncation
// ---------------------------------------------------------------------------

/** Hard safety caps far above what the bounded inputs (≤15 holdings' facts, ≤5 enriched assets, ≤25 events, 13 macro types) can realistically produce — a genuine overflow deterministically truncates by the documented priority order below and sets `graph.truncated`. */
export const MAX_GRAPH_NODES = 200;
export const MAX_GRAPH_EDGES = 400;

/** Per-asset peer-edge cap. Peers are admitted in canonical alphabetical pair order, SAME_INDUSTRY before SAME_SECTOR (the closer relationship wins scarce slots) — deterministic priority, never insertion order. */
export const MAX_PEER_EDGES_PER_ASSET = 5;

/** Events considered for the graph, in ascending event-id order (deterministic, input-order independent) — 5D itself emits far fewer per request in practice. */
export const MAX_EVENTS_FOR_GRAPH = 25;

/** Minimum |Pearson coefficient| before a CORRELATED_WITH edge is asserted — a near-zero correlation is the honest ABSENCE of a relationship, not a weak one. Same conservative-threshold discipline as `sector-intelligence/metrics.ts`'s bands. */
export const CORRELATION_EDGE_MIN_ABS = 0.5;

/** Deterministic truncation priority when a hard cap is hit — structural identity first (an asset with no sector membership is near-useless to 5H), context last. */
const NODE_KIND_PRIORITY: RelationshipNodeKind[] = [
  "ASSET",
  "SECTOR",
  "INDUSTRY",
  "MARKET",
  "EVENT",
  "MACRO",
];

const EDGE_TYPE_PRIORITY: RelationshipEdgeType[] = [
  "BELONGS_TO_SECTOR",
  "BELONGS_TO_INDUSTRY",
  "BENCHMARKED_BY",
  "TRACKS_SECTOR",
  "DIVERGES_FROM_SECTOR",
  "TRACKS_MARKET",
  "DIVERGES_FROM_MARKET",
  "CORRELATED_WITH",
  "EVENT_AFFECTS_ASSET",
  "SAME_INDUSTRY",
  "SAME_SECTOR",
  "MACRO_CONTEXT",
];

// ---------------------------------------------------------------------------
// Identity helpers
// ---------------------------------------------------------------------------

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildNodeId(kind: RelationshipNodeKind, key: string): string {
  return `${kind.toLowerCase()}:${slugify(key)}`;
}

function buildEdgeId(
  type: RelationshipEdgeType,
  from: string,
  to: string,
  window: MarketFactWindow | null,
): string {
  return [type.toLowerCase(), from, to, ...(window ? [window] : [])].join(":");
}

/** Fail-closed provenance combination: LIVE only survives meeting LIVE — any non-live contributor decides the result. */
function combineProvenance(
  a: SourceProvenanceStatus,
  b: SourceProvenanceStatus,
): SourceProvenanceStatus {
  return a === "LIVE" ? b : a;
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

export type BuildRelationshipGraphInput = {
  marketFacts: MarketFact[];
  companyFacts: CompanyFact[];
  financialEvents: FinancialEvent[];
  macroFacts: MacroFact[];
  sectorFacts: SectorFact[];
  /** Relevance metadata only (`RelationshipNode.personalContext`) plus the guaranteed base of the bounded asset universe — never an input to any objective edge. */
  portfolioSymbols: string[];
  watchlistSymbols: string[];
  /** The batch's one shared clock (`IntelligenceFacts.generatedAt`). */
  observedAt: string;
};

type EdgeDraft = {
  type: RelationshipEdgeType;
  from: string;
  to: string;
  window?: MarketFactWindow | null;
  strength?: number | null;
  sourceRefs: string[];
  provenance: SourceProvenanceStatus;
  isSimulated: boolean;
};

class GraphAssembler {
  private readonly nodes = new Map<string, RelationshipNode>();
  private readonly edges = new Map<string, RelationshipEdge>();

  constructor(private readonly observedAt: string) {}

  addNode(
    kind: RelationshipNodeKind,
    key: string,
    label: string,
    personalContext: RelationshipNode["personalContext"] = null,
  ): string {
    const id = buildNodeId(kind, key);
    const existing = this.nodes.get(id);
    if (existing) {
      // Relevance metadata merges true-wins; identity fields never change.
      if (personalContext && existing.personalContext) {
        existing.personalContext = {
          isHolding: existing.personalContext.isHolding || personalContext.isHolding,
          isWatchlisted: existing.personalContext.isWatchlisted || personalContext.isWatchlisted,
        };
      } else if (personalContext) {
        existing.personalContext = personalContext;
      }
      return id;
    }
    this.nodes.set(id, { id, kind, key, label, personalContext });
    return id;
  }

  addEdge(draft: EdgeDraft): void {
    const window = draft.window ?? null;
    const id = buildEdgeId(draft.type, draft.from, draft.to, window);
    const existing = this.edges.get(id);
    if (existing) {
      // Same relationship re-established by another fact: merge the audit
      // trail, fail-closed combine provenance/simulation.
      existing.sourceRefs = Array.from(
        new Set([...existing.sourceRefs, ...draft.sourceRefs]),
      ).sort();
      existing.provenance = combineProvenance(existing.provenance, draft.provenance);
      existing.isSimulated = existing.isSimulated || draft.isSimulated;
      return;
    }
    this.edges.set(id, {
      id,
      type: draft.type,
      from: draft.from,
      to: draft.to,
      window,
      strength: draft.strength ?? null,
      observedAt: this.observedAt,
      sourceRefs: [...draft.sourceRefs].sort(),
      provenance: draft.provenance,
      isSimulated: draft.isSimulated,
    });
  }

  /** Deterministic final ordering + cap enforcement — see the priority constants above. */
  finalize(): RelationshipGraph {
    const kindRank = new Map(NODE_KIND_PRIORITY.map((kind, index) => [kind, index]));
    const typeRank = new Map(EDGE_TYPE_PRIORITY.map((type, index) => [type, index]));

    let nodes = Array.from(this.nodes.values()).sort(
      (a, b) =>
        (kindRank.get(a.kind) ?? 99) - (kindRank.get(b.kind) ?? 99) || a.id.localeCompare(b.id),
    );
    let edges = Array.from(this.edges.values()).sort(
      (a, b) =>
        (typeRank.get(a.type) ?? 99) - (typeRank.get(b.type) ?? 99) || a.id.localeCompare(b.id),
    );

    let truncated = false;
    if (nodes.length > MAX_GRAPH_NODES) {
      nodes = nodes.slice(0, MAX_GRAPH_NODES);
      truncated = true;
    }
    // An edge must never reference a truncated-away node.
    const survivingNodeIds = new Set(nodes.map((node) => node.id));
    const connectedEdges = edges.filter(
      (edge) => survivingNodeIds.has(edge.from) && survivingNodeIds.has(edge.to),
    );
    if (connectedEdges.length !== edges.length) truncated = true;
    edges = connectedEdges;
    if (edges.length > MAX_GRAPH_EDGES) {
      edges = edges.slice(0, MAX_GRAPH_EDGES);
      truncated = true;
    }

    return { nodes, edges, observedAt: this.observedAt, truncated };
  }
}

/** CompanyFact has `isSimulated` but no provenance field of its own — same derivation the Research market-data connector applies to `MarketQuote`. */
function provenanceFromSimulated(isSimulated: boolean): SourceProvenanceStatus {
  return isSimulated ? "FALLBACK" : "LIVE";
}

export function buildRelationshipGraph(input: BuildRelationshipGraphInput): RelationshipGraph {
  const graph = new GraphAssembler(input.observedAt);

  const portfolioSet = new Set(input.portfolioSymbols.map((symbol) => symbol.trim().toUpperCase()));
  const watchlistSet = new Set(input.watchlistSymbols.map((symbol) => symbol.trim().toUpperCase()));

  const addAssetNode = (rawSymbol: string): string => {
    const symbol = rawSymbol.trim().toUpperCase();
    return graph.addNode("ASSET", symbol, symbol, {
      isHolding: portfolioSet.has(symbol),
      isWatchlisted: watchlistSet.has(symbol),
    });
  };

  // The guaranteed base of the bounded asset universe — every held/watched
  // symbol gets a node even with zero facts this run (5H can still see it).
  for (const symbol of [...portfolioSet, ...watchlistSet]) addAssetNode(symbol);

  // -------------------------------------------------------------------------
  // 5C CompanyFacts → taxonomy membership (real sector/industry ONLY — an
  // asset with no SECTOR/INDUSTRY CompanyFact this run simply gets no
  // membership edge; AssetCategory is never consulted anywhere here).
  // -------------------------------------------------------------------------
  const sectorFactByAsset = new Map<string, { value: string; factId: string }>();
  const industryFactByAsset = new Map<string, { value: string; factId: string }>();

  for (const fact of input.companyFacts) {
    if (fact.factType === "SECTOR" && typeof fact.value === "string") {
      sectorFactByAsset.set(fact.assetSymbol, { value: fact.value, factId: fact.id });
      const assetId = addAssetNode(fact.assetSymbol);
      const sectorId = graph.addNode("SECTOR", fact.value, fact.value);
      graph.addEdge({
        type: "BELONGS_TO_SECTOR",
        from: assetId,
        to: sectorId,
        sourceRefs: [fact.id],
        provenance: provenanceFromSimulated(fact.isSimulated),
        isSimulated: fact.isSimulated,
      });
    }
    if (fact.factType === "INDUSTRY" && typeof fact.value === "string") {
      industryFactByAsset.set(fact.assetSymbol, { value: fact.value, factId: fact.id });
      const assetId = addAssetNode(fact.assetSymbol);
      const industryId = graph.addNode("INDUSTRY", fact.value, fact.value);
      graph.addEdge({
        type: "BELONGS_TO_INDUSTRY",
        from: assetId,
        to: industryId,
        sourceRefs: [fact.id],
        provenance: provenanceFromSimulated(fact.isSimulated),
        isSimulated: fact.isSimulated,
      });
    }
  }

  // -------------------------------------------------------------------------
  // MARKET node identity — established FIRST, from every market-anchored
  // fact's own real benchmark symbol, so no later pass depends on where a
  // fact happened to sit in its input array (input-order independence). V1
  // has exactly one broad-market benchmark ("SPX", Phase 5B's
  // MARKET_BENCHMARK_SYMBOL); if inputs ever carried several, the
  // lexicographically smallest symbol is the deterministic anchor for
  // market-scoped edges — never first-seen order.
  // -------------------------------------------------------------------------
  const marketSymbols = new Set<string>();
  for (const fact of input.sectorFacts) {
    if (fact.factType === "SECTOR_VS_MARKET_RETURN" && fact.benchmarkSymbol) {
      marketSymbols.add(fact.benchmarkSymbol);
    }
  }
  for (const fact of input.marketFacts) {
    if (fact.factType === "CORRELATION" && fact.benchmarkSymbol) {
      marketSymbols.add(fact.benchmarkSymbol);
    }
  }
  for (const symbol of marketSymbols) graph.addNode("MARKET", symbol, symbol);
  const marketAnchorId =
    marketSymbols.size > 0 ? buildNodeId("MARKET", Array.from(marketSymbols).sort()[0]) : null;

  // -------------------------------------------------------------------------
  // 5F SectorFacts → benchmark mapping + tracking/divergence CONVERSION.
  // The classification reasons on MOVE_CLASSIFICATION are 5F's own audit
  // trail — read verbatim, never recomputed from returns here.
  // -------------------------------------------------------------------------
  for (const fact of input.sectorFacts) {
    if (fact.factType === "SECTOR_BENCHMARK_RETURN" && fact.benchmarkSymbol) {
      const sectorId = graph.addNode("SECTOR", fact.sector, fact.sector);
      const benchmarkAssetId = addAssetNode(fact.benchmarkSymbol);
      graph.addEdge({
        // Window-less on purpose: which ETF benchmarks a sector isn't a
        // window-scoped truth — all four windows' facts merge into one edge
        // whose sourceRefs cite every one of them.
        type: "BENCHMARKED_BY",
        from: sectorId,
        to: benchmarkAssetId,
        sourceRefs: [fact.id],
        provenance: fact.provenance,
        isSimulated: fact.isSimulated,
      });
    }

    if (fact.factType === "MOVE_CLASSIFICATION" && fact.assetSymbol) {
      const reasons = fact.classificationReasons;
      const assetId = addAssetNode(fact.assetSymbol);
      const sectorId = graph.addNode("SECTOR", fact.sector, fact.sector);

      if (reasons.includes("asset-tracked-sector")) {
        graph.addEdge({
          type: "TRACKS_SECTOR",
          from: assetId,
          to: sectorId,
          window: fact.window,
          sourceRefs: [fact.id],
          provenance: fact.provenance,
          isSimulated: fact.isSimulated,
        });
      }
      if (reasons.includes("asset-diverged-from-sector")) {
        graph.addEdge({
          type: "DIVERGES_FROM_SECTOR",
          from: assetId,
          to: sectorId,
          window: fact.window,
          sourceRefs: [fact.id],
          provenance: fact.provenance,
          isSimulated: fact.isSimulated,
        });
      }

      // Sector↔market tracking is the sector-level half of the same
      // classification — anchored only to a MARKET node with a real,
      // fact-established identity; a classification whose market leg never
      // produced a fact gets no market edge, never an invented anchor.
      if (marketAnchorId) {
        if (reasons.includes("sector-tracked-market")) {
          graph.addEdge({
            type: "TRACKS_MARKET",
            from: sectorId,
            to: marketAnchorId,
            window: fact.window,
            sourceRefs: [fact.id],
            provenance: fact.provenance,
            isSimulated: fact.isSimulated,
          });
        }
        if (reasons.includes("sector-diverged-from-market")) {
          graph.addEdge({
            type: "DIVERGES_FROM_MARKET",
            from: sectorId,
            to: marketAnchorId,
            window: fact.window,
            sourceRefs: [fact.id],
            provenance: fact.provenance,
            isSimulated: fact.isSimulated,
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5B MarketFacts → benchmark correlation edges (threshold-gated).
  // -------------------------------------------------------------------------
  for (const fact of input.marketFacts) {
    if (fact.factType !== "CORRELATION" || !fact.benchmarkSymbol) continue;
    if (Math.abs(fact.value) < CORRELATION_EDGE_MIN_ABS) continue;
    const assetId = addAssetNode(fact.assetSymbol);
    graph.addEdge({
      type: "CORRELATED_WITH",
      from: assetId,
      to: buildNodeId("MARKET", fact.benchmarkSymbol),
      strength: fact.value,
      sourceRefs: [fact.id],
      provenance: provenanceFromSimulated(fact.isSimulated),
      isSimulated: fact.isSimulated,
    });
  }

  // -------------------------------------------------------------------------
  // 5D FinancialEvents → EVENT nodes + explicit-resolution edges.
  // Ascending-id order + cap = deterministic, input-order-independent
  // selection. An event with no resolved assets still gets its node (it IS
  // real information) — just no edges, never a fabricated link.
  // -------------------------------------------------------------------------
  const selectedEvents = [...input.financialEvents]
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, MAX_EVENTS_FOR_GRAPH);

  for (const event of selectedEvents) {
    const eventNodeId = graph.addNode("EVENT", event.id, event.canonicalTitle);
    for (const symbol of event.affectedAssets) {
      graph.addEdge({
        type: "EVENT_AFFECTS_ASSET",
        from: eventNodeId,
        to: addAssetNode(symbol),
        sourceRefs: [event.id],
        provenance: event.provenance,
        isSimulated: event.isSimulated,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 5E MacroFacts → MACRO context nodes, anchored to MARKET (never to an
  // individual asset — the taxonomy is structurally incapable of "CPI →
  // AAPL"; deeper relevance is 5H's job). Macro nodes exist even without a
  // MARKET node to anchor to (standalone context).
  // -------------------------------------------------------------------------
  for (const fact of input.macroFacts) {
    const macroNodeId = graph.addNode("MACRO", fact.factType, fact.factType);
    if (marketAnchorId) {
      graph.addEdge({
        type: "MACRO_CONTEXT",
        from: marketAnchorId,
        to: macroNodeId,
        sourceRefs: [fact.id],
        provenance: fact.provenance,
        isSimulated: fact.isSimulated,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Peer relationships — ONLY from real CompanyFact taxonomy, ONLY within
  // the already-enriched bounded universe (companyFacts exist for at most
  // MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT symbols). These are explicitly NOT
  // complete market peer sets — just "these known assets share a real
  // industry/sector". SAME_INDUSTRY admitted before SAME_SECTOR, pairs in
  // canonical alphabetical order, per-asset cap enforced on both endpoints.
  // -------------------------------------------------------------------------
  const taxonomyAssets = Array.from(
    new Set([...sectorFactByAsset.keys(), ...industryFactByAsset.keys()]),
  ).sort();
  const peerEdgeCount = new Map<string, number>();

  const tryAddPeerEdge = (
    type: "SAME_INDUSTRY" | "SAME_SECTOR",
    a: string,
    b: string,
    sourceRefs: string[],
  ): void => {
    const countA = peerEdgeCount.get(a) ?? 0;
    const countB = peerEdgeCount.get(b) ?? 0;
    if (countA >= MAX_PEER_EDGES_PER_ASSET || countB >= MAX_PEER_EDGES_PER_ASSET) return;
    graph.addEdge({
      type,
      from: addAssetNode(a),
      to: addAssetNode(b),
      sourceRefs,
      provenance: "LIVE",
      isSimulated: false,
    });
    peerEdgeCount.set(a, countA + 1);
    peerEdgeCount.set(b, countB + 1);
  };

  for (let i = 0; i < taxonomyAssets.length; i += 1) {
    for (let j = i + 1; j < taxonomyAssets.length; j += 1) {
      const [a, b] = [taxonomyAssets[i], taxonomyAssets[j]];
      const industryA = industryFactByAsset.get(a);
      const industryB = industryFactByAsset.get(b);
      if (industryA && industryB && industryA.value === industryB.value) {
        tryAddPeerEdge("SAME_INDUSTRY", a, b, [industryA.factId, industryB.factId]);
      }
    }
  }
  for (let i = 0; i < taxonomyAssets.length; i += 1) {
    for (let j = i + 1; j < taxonomyAssets.length; j += 1) {
      const [a, b] = [taxonomyAssets[i], taxonomyAssets[j]];
      const sectorA = sectorFactByAsset.get(a);
      const sectorB = sectorFactByAsset.get(b);
      if (!sectorA || !sectorB || sectorA.value !== sectorB.value) continue;
      // A same-industry pair is already connected by the closer
      // relationship — never doubled with a SAME_SECTOR edge too.
      const industryA = industryFactByAsset.get(a);
      const industryB = industryFactByAsset.get(b);
      if (industryA && industryB && industryA.value === industryB.value) continue;
      tryAddPeerEdge("SAME_SECTOR", a, b, [sectorA.factId, sectorB.factId]);
    }
  }

  return graph.finalize();
}
