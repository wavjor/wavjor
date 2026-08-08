import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { MarketFactWindow } from "@/features/market-intelligence/types";

/**
 * Phase 5G — the bounded, provider-neutral Relationship Graph contract.
 * NOT a generic knowledge graph: a structural map of how the entities and
 * facts Wavjor ALREADY knows (5B–5F fact families) connect, built in-memory
 * per request so 5H Fusion can reason across domains without rediscovering
 * relationships. No DB, no persistence, no AI, zero provider calls — every
 * node/edge is a deterministic restatement of an already-built fact/event,
 * traceable back to it via `sourceRefs`.
 *
 * Deliberately distinct from the Intelligence Brain's own Evidence Graph
 * (`brain/`): that one links signals↔evidence WITHIN one Brain pass; this
 * one links financial ENTITIES (assets, sectors, events, macro context)
 * across fact families. Neither replaces the other.
 *
 * Facts remain facts, events remain events — a relationship only describes
 * that a connection exists and why (which fact established it), never a
 * new computed value and never a causal claim.
 */

/**
 * V1 node kinds. There is deliberately NO separate COMPANY kind: this
 * codebase's canonical identity for a company is its ticker symbol
 * everywhere (`CompanyFact.assetSymbol`, `SignalEntity.symbol`,
 * `FinancialEvent.primaryEntity.symbol`), so a separate company node would
 * be a duplicate identity for the same thing — the ASSET node is the
 * company-as-instrument, per the "prefer the simpler canonical identity"
 * rule. Sector benchmark ETFs (XLK, ...) are ASSET nodes too — they ARE
 * real listed instruments, not a new kind.
 */
export type RelationshipNodeKind = "ASSET" | "SECTOR" | "INDUSTRY" | "MARKET" | "EVENT" | "MACRO";

export type RelationshipNode = {
  /** Deterministic: `<kind lowercase>:<slug(key)>` — same entity always produces the same id regardless of input order. */
  id: string;
  kind: RelationshipNodeKind;
  /**
   * The canonical identity within the kind, reusing this codebase's
   * existing conventions verbatim: uppercase ticker for ASSET/MARKET, the
   * real `CompanyFact` SECTOR/INDUSTRY string for SECTOR/INDUSTRY, the
   * `FinancialEvent.id` for EVENT, the `MacroFactType` for MACRO — never a
   * new identity scheme.
   */
  key: string;
  label: string;
  /**
   * ASSET-only personalization metadata (`null` on every other kind) —
   * whether THIS user holds/watches the asset. Deliberately node METADATA
   * rather than edges: V1 has no user node for a context edge to point at,
   * and keeping relevance out of the edge set entirely is the simplest
   * structural guarantee that personalization can never alter an objective
   * relationship ("personalization changes relevance, never truth").
   */
  personalContext: { isHolding: boolean; isWatchlisted: boolean } | null;
};

/**
 * V1 edge taxonomy — every type is derivable honestly from an existing
 * fact family, chosen as the smallest defensible set (see `builder.ts` for
 * exactly which fact type produces which edge). All V1 edges are OBJECTIVE
 * relationships: identical for every user given the same facts.
 * PORTFOLIO_CONTEXT/WATCHLIST_CONTEXT edges from the phase's candidate
 * list are deliberately NOT edge types — relevance lives only in
 * `RelationshipNode.personalContext` (see its doc comment).
 *
 * Explicitly NOT derivable in V1 and therefore absent:
 * `EVENT_AFFECTS_SECTOR` (a 5D `FinancialEvent` carries no resolved sector
 * identity — even a SECTOR-typed event resolves to symbols, not a sector
 * name, so a sector-level edge would be an inference, not a restatement).
 */
export type RelationshipEdgeType =
  // From CompanyFact SECTOR/INDUSTRY (5C) — real taxonomy membership.
  | "BELONGS_TO_SECTOR"
  | "BELONGS_TO_INDUSTRY"
  // From SectorFact SECTOR_BENCHMARK_RETURN's benchmarkSymbol (5F catalog).
  | "BENCHMARKED_BY"
  // From SectorFact MOVE_CLASSIFICATION's own classificationReasons (5F) —
  // converted, never recomputed. Window-scoped: TRACKS on 5D and DIVERGES
  // on 60D can honestly coexist as separate edges.
  | "TRACKS_SECTOR"
  | "DIVERGES_FROM_SECTOR"
  | "TRACKS_MARKET"
  | "DIVERGES_FROM_MARKET"
  // From MarketFact CORRELATION (5B) — benchmark-anchored, real Pearson value.
  | "CORRELATED_WITH"
  // From FinancialEvent.affectedAssets (5D). Means "the event record
  // explicitly resolves to this asset" — NEVER "this event caused a move".
  | "EVENT_AFFECTS_ASSET"
  // Peer relationships (5G's own, from real CompanyFact taxonomy only —
  // never AssetCategory, never fuzzy matching, bounded to the known
  // universe; see `builder.ts`'s peer section).
  | "SAME_INDUSTRY"
  | "SAME_SECTOR"
  // From MacroFact (5E) — pure context anchoring, structurally incapable
  // of expressing causality (it only ever links MARKET→MACRO, never an
  // individual asset).
  | "MACRO_CONTEXT";

export type RelationshipEdge = {
  /** Deterministic: `<type lowercase>:<fromId>:<toId>[:<window>]` — same relationship always produces the same id regardless of input order. */
  id: string;
  type: RelationshipEdgeType;
  /** Node id. For SAME_INDUSTRY/SAME_SECTOR (semantically undirected) `from`/`to` are in canonical alphabetical order — one edge per pair, never two mirrored copies. */
  from: string;
  to: string;
  /** Set only on window-scoped edges (the TRACKS/DIVERGES family) — reuses `MarketFactWindow` verbatim. `null` elsewhere. */
  window: MarketFactWindow | null;
  /** Only CORRELATED_WITH carries a strength: the real Pearson coefficient copied from the source `MarketFact` — never an invented/AI confidence score. `null` on every other type. */
  strength: number | null;
  observedAt: string;
  /** The fact/event ids that established this relationship, sorted — the full "why does this relationship exist?" trail 5H needs. Never a raw provider payload. */
  sourceRefs: string[];
  /** Fail-closed combination over every contributing source: `LIVE` only when EVERY source was live; any simulated/fallback contributor makes the whole edge non-live (see `builder.ts`'s `combineProvenance`). Reuses the Research Engine's vocabulary. */
  provenance: SourceProvenanceStatus;
  /** `true` if ANY contributing source was simulated — mirrors every other fact family's `isSimulated` vocabulary, fail-closed. */
  isSimulated: boolean;
};

export type RelationshipGraph = {
  /** Sorted by (kind priority, id) — deterministic, input-order independent. */
  nodes: RelationshipNode[];
  /** Sorted by (type priority, id) — deterministic, input-order independent. */
  edges: RelationshipEdge[];
  observedAt: string;
  /** `true` only when a hard cap (`MAX_GRAPH_NODES`/`MAX_GRAPH_EDGES`) forced deterministic truncation — an honest signal to 5H that the graph is a prefix of the full derivable set, never a silent drop. */
  truncated: boolean;
};
