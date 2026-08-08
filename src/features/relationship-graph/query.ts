import { buildNodeId } from "@/features/relationship-graph/builder";
import type {
  RelationshipEdge,
  RelationshipEdgeType,
  RelationshipGraph,
  RelationshipNode,
} from "@/features/relationship-graph/types";

/**
 * Phase 5G — the small, bounded, deterministic query surface 5H Fusion
 * will consume. Pure linear scans over an already-bounded graph (≤
 * `MAX_GRAPH_NODES`/`MAX_GRAPH_EDGES` — see `builder.ts`), so every query
 * here is O(E) worst case; no indexes, no query language, no traversal
 * engine — deliberately not a graph framework.
 */

export function getNode(graph: RelationshipGraph, nodeId: string): RelationshipNode | null {
  return graph.nodes.find((node) => node.id === nodeId) ?? null;
}

export function getEdgesByType(
  graph: RelationshipGraph,
  type: RelationshipEdgeType,
): RelationshipEdge[] {
  return graph.edges.filter((edge) => edge.type === type);
}

/** Every edge touching the node, either direction — the raw material for "what do we know structurally about X?". */
export function getRelationshipsForAsset(
  graph: RelationshipGraph,
  symbol: string,
): RelationshipEdge[] {
  const nodeId = buildNodeId("ASSET", symbol.trim().toUpperCase());
  return graph.edges.filter((edge) => edge.from === nodeId || edge.to === nodeId);
}

export type RelationshipNeighbor = {
  edge: RelationshipEdge;
  node: RelationshipNode;
};

/** Each edge touching `nodeId`, paired with the node on its other end. An edge whose far node was truncated away never appears (builder guarantees edges only reference surviving nodes). */
export function getNeighbors(graph: RelationshipGraph, nodeId: string): RelationshipNeighbor[] {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const neighbors: RelationshipNeighbor[] = [];
  for (const edge of graph.edges) {
    const otherId = edge.from === nodeId ? edge.to : edge.to === nodeId ? edge.from : null;
    if (otherId === null) continue;
    const node = nodeById.get(otherId);
    if (node) neighbors.push({ edge, node });
  }
  return neighbors;
}

/** The asset's real sector node via its BELONGS_TO_SECTOR edge — `null` when this run established no real sector membership (missing stays missing; AssetCategory is never a fallback). */
export function getSectorForAsset(
  graph: RelationshipGraph,
  symbol: string,
): RelationshipNode | null {
  const assetId = buildNodeId("ASSET", symbol.trim().toUpperCase());
  const membership = graph.edges.find(
    (edge) => edge.type === "BELONGS_TO_SECTOR" && edge.from === assetId,
  );
  if (!membership) return null;
  return getNode(graph, membership.to);
}

/** Every EVENT node whose 5D record explicitly resolved to this asset — explicit resolution only, never "an event that might explain a move". */
export function getEventsForAsset(graph: RelationshipGraph, symbol: string): RelationshipNode[] {
  const assetId = buildNodeId("ASSET", symbol.trim().toUpperCase());
  const eventNodeIds = graph.edges
    .filter((edge) => edge.type === "EVENT_AFFECTS_ASSET" && edge.to === assetId)
    .map((edge) => edge.from);
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  return eventNodeIds
    .map((id) => nodeById.get(id))
    .filter((node): node is RelationshipNode => node !== undefined);
}

/** Peer assets via SAME_INDUSTRY/SAME_SECTOR edges (either direction), closest relationship first (industry before sector), then symbol order — the same deterministic priority the builder admits peers with. */
export function getRelatedAssets(graph: RelationshipGraph, symbol: string): RelationshipNeighbor[] {
  const assetId = buildNodeId("ASSET", symbol.trim().toUpperCase());
  return getNeighbors(graph, assetId)
    .filter(
      (neighbor) => neighbor.edge.type === "SAME_INDUSTRY" || neighbor.edge.type === "SAME_SECTOR",
    )
    .sort((a, b) => {
      if (a.edge.type !== b.edge.type) return a.edge.type === "SAME_INDUSTRY" ? -1 : 1;
      return a.node.key.localeCompare(b.node.key);
    });
}
