import type { IntelligenceSignal, IntelligenceStory } from "@/features/intelligence-engine/types";
import type {
  BrainFinding,
  CompoundFinding,
  ConflictFinding,
  EvidenceEdge,
  EvidenceGraph,
  EvidenceNode,
  RankedFinding,
} from "@/features/intelligence-engine/brain/types";

export type EvidenceGraphInput = {
  signals: IntelligenceSignal[];
  stories: IntelligenceStory[];
  compoundFindings: CompoundFinding[];
  conflictFindings: ConflictFinding[];
  ranked: RankedFinding[];
};

function findAbsorbingFinding(
  storySignalIds: string[],
  findings: BrainFinding[],
): BrainFinding | null {
  return (
    findings.find((finding) => {
      const ids = new Set(finding.signalIds);
      return storySignalIds.length > 0 && storySignalIds.every((id) => ids.has(id));
    }) ?? null
  );
}

/**
 * Builds a request-scoped, read-only-after-construction Evidence Graph
 * (accepted Phase 1 architecture, section 11). Every node/edge traces back
 * to a real V1 signal, evidence item, story, or Brain finding — nothing is
 * invented here, this is a pure structural transform of data the pipeline
 * already computed.
 */
export function buildEvidenceGraph(input: EvidenceGraphInput): EvidenceGraph {
  const nodes: EvidenceNode[] = [];
  const edges: EvidenceEdge[] = [];
  const seenNodeIds = new Set<string>();

  function addNode(node: EvidenceNode) {
    if (seenNodeIds.has(node.id)) return;
    seenNodeIds.add(node.id);
    nodes.push(node);
  }

  for (const signal of input.signals) {
    addNode({ id: signal.id, kind: "signal", label: signal.headline });
    signal.evidence.forEach((item, index) => {
      const evidenceNodeId = `${signal.id}:evidence:${index}`;
      addNode({
        id: evidenceNodeId,
        kind: "evidence-item",
        label: `${item.metric}: ${item.value}${item.unit ?? ""}`,
      });
      edges.push({ from: signal.id, to: evidenceNodeId, relation: "supports" });
    });
  }

  for (const story of input.stories) {
    addNode({ id: story.id, kind: "story", label: story.headline });
    for (const signalId of story.signalIds) {
      if (!seenNodeIds.has(signalId)) continue;
      edges.push({ from: story.id, to: signalId, relation: "derivedFrom" });
    }
  }

  for (const compound of input.compoundFindings) {
    addNode({ id: compound.id, kind: "finding", label: compound.headline });
    for (const signalId of compound.signalIds) {
      if (!seenNodeIds.has(signalId)) continue;
      edges.push({ from: compound.id, to: signalId, relation: "reinforces" });
    }
  }

  for (const conflict of input.conflictFindings) {
    addNode({ id: conflict.id, kind: "finding", label: conflict.headline });
    for (const signalId of conflict.signalIds) {
      if (!seenNodeIds.has(signalId)) continue;
      edges.push({ from: conflict.id, to: signalId, relation: "conflictsWith" });
    }
  }

  const allFindings: BrainFinding[] = [...input.compoundFindings, ...input.conflictFindings];
  for (const entry of input.ranked) {
    if (entry.kind !== "story" || !entry.suppressed) continue;
    const story = entry.finding as IntelligenceStory;
    const absorbingFinding = findAbsorbingFinding(story.signalIds, allFindings);
    if (absorbingFinding) {
      edges.push({ from: story.id, to: absorbingFinding.id, relation: "absorbedInto" });
    }
  }

  return { nodes, edges };
}
