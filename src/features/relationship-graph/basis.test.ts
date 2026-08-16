import { describe, expect, it } from "vitest";
import { relationshipBasisForEdgeType } from "@/features/relationship-graph/basis";
import type { RelationshipEdgeType } from "@/features/relationship-graph/types";

const ALL_EDGE_TYPES: RelationshipEdgeType[] = [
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

describe("relationshipBasisForEdgeType", () => {
  it("labels CORRELATED_WITH -- the only edge type backed by a real Pearson coefficient -- as CORRELATION", () => {
    expect(relationshipBasisForEdgeType("CORRELATED_WITH")).toBe("CORRELATION");
  });

  it("labels every other edge type as ASSOCIATION -- a structural/topical link, never a statistical or causal claim", () => {
    for (const type of ALL_EDGE_TYPES) {
      if (type === "CORRELATED_WITH") continue;
      expect(relationshipBasisForEdgeType(type)).toBe("ASSOCIATION");
    }
  });

  it("never produces a CAUSAL_EVIDENCE label for any known edge type -- this graph never asserts causation", () => {
    for (const type of ALL_EDGE_TYPES) {
      expect(relationshipBasisForEdgeType(type)).not.toBe("CAUSAL_EVIDENCE");
    }
  });
});
