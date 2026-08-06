import { describe, expect, it } from "vitest";
import { buildEvidenceGraph } from "@/features/intelligence-engine/brain/evidence-graph";
import { runImportanceEngine } from "@/features/intelligence-engine/brain/importance-engine";
import {
  buildCompoundFinding,
  buildConflictFinding,
} from "@/features/intelligence-engine/brain/shared";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";

describe("buildEvidenceGraph", () => {
  it("builds a signal node and an evidence-item node per evidence entry, linked by 'supports'", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const graph = buildEvidenceGraph({
      signals: [a],
      stories: [],
      compoundFindings: [],
      conflictFindings: [],
      ranked: [],
    });
    expect(graph.nodes.some((node) => node.id === a.id && node.kind === "signal")).toBe(true);
    expect(graph.nodes.filter((node) => node.kind === "evidence-item")).toHaveLength(
      a.evidence.length,
    );
    expect(graph.edges.some((edge) => edge.from === a.id && edge.relation === "supports")).toBe(
      true,
    );
  });

  it("links a story to its constituent signals via 'derivedFrom'", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const graph = buildEvidenceGraph({
      signals: [a],
      stories: [story],
      compoundFindings: [],
      conflictFindings: [],
      ranked: [],
    });
    expect(graph.edges).toContainEqual({ from: story.id, to: a.id, relation: "derivedFrom" });
  });

  it("links a compound finding via 'reinforces' and a conflict finding via 'conflictsWith'", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const b = buildSignal({ evaluator: "single-position-risk" });
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [a, b],
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const conflict = buildConflictFinding({
      conflictKind: "performance-vs-risk",
      a,
      b,
      entity: a.entity,
      headline: "h2",
      summary: "s2",
    });
    const graph = buildEvidenceGraph({
      signals: [a, b],
      stories: [],
      compoundFindings: [compound],
      conflictFindings: [conflict],
      ranked: [],
    });
    expect(graph.edges).toContainEqual({ from: compound.id, to: a.id, relation: "reinforces" });
    expect(graph.edges).toContainEqual({ from: conflict.id, to: a.id, relation: "conflictsWith" });
  });

  it("adds an 'absorbedInto' edge for a story fully covered by a compound finding", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [a],
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const ranked = runImportanceEngine({
      stories: [story],
      compoundFindings: [compound],
      conflictFindings: [],
    });
    const graph = buildEvidenceGraph({
      signals: [a],
      stories: [story],
      compoundFindings: [compound],
      conflictFindings: [],
      ranked,
    });
    expect(graph.edges).toContainEqual({
      from: story.id,
      to: compound.id,
      relation: "absorbedInto",
    });
  });

  it("never adds a duplicate node id", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const graph = buildEvidenceGraph({
      signals: [a],
      stories: [story],
      compoundFindings: [],
      conflictFindings: [],
      ranked: [],
    });
    const ids = graph.nodes.map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("returns empty nodes/edges for empty input, never throws", () => {
    const graph = buildEvidenceGraph({
      signals: [],
      stories: [],
      compoundFindings: [],
      conflictFindings: [],
      ranked: [],
    });
    expect(graph).toEqual({ nodes: [], edges: [] });
  });
});
