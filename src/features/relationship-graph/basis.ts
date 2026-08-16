import type { RelationshipEdgeType } from "@/features/relationship-graph/types";

/**
 * Wavjor Radar Expansion section 9 — every `RelationshipEdgeType` was
 * already designed, by construction, to never assert causation (see each
 * type's own doc comment in `types.ts`, e.g. `EVENT_AFFECTS_ASSET`:
 * "NEVER 'this event caused a move'"). What was missing was an explicit,
 * queryable label distinguishing the one edge type with a real statistical
 * relationship (`CORRELATED_WITH`, backed by an actual Pearson coefficient
 * in `RelationshipEdge.strength`) from every other edge, which states a
 * structural/topical link (sector membership, benchmark tracking, event
 * resolution, macro anchoring) with no coefficient at all.
 *
 * No `CAUSAL_EVIDENCE` case exists because nothing in this graph ever
 * produces one — adding the type here without a real source would be
 * exactly the fabrication this task explicitly forbids.
 */
export type RelationshipBasis = "CORRELATION" | "ASSOCIATION";

const CORRELATION_EDGE_TYPES: ReadonlySet<RelationshipEdgeType> = new Set(["CORRELATED_WITH"]);

export function relationshipBasisForEdgeType(type: RelationshipEdgeType): RelationshipBasis {
  return CORRELATION_EDGE_TYPES.has(type) ? "CORRELATION" : "ASSOCIATION";
}
