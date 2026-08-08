import { describe, expect, it } from "vitest";
import { buildRelationshipGraph } from "@/features/relationship-graph/builder";
import {
  getEdgesByType,
  getEventsForAsset,
  getNeighbors,
  getNode,
  getRelatedAssets,
  getRelationshipsForAsset,
  getSectorForAsset,
} from "@/features/relationship-graph/query";
import {
  buildCompanyIndustryFact,
  buildCompanySectorFact,
  buildFinancialEventFixture,
  buildGraphInput,
  buildMoveClassificationFact,
  buildSectorBenchmarkReturnFact,
} from "@/features/relationship-graph/test-fixtures";

const GRAPH = buildRelationshipGraph(
  buildGraphInput({
    companyFacts: [
      buildCompanySectorFact("AAPL", "Technology"),
      buildCompanyIndustryFact("AAPL", "Consumer Electronics"),
      buildCompanySectorFact("MSFT", "Technology"),
      buildCompanyIndustryFact("MSFT", "Software—Infrastructure"),
      buildCompanySectorFact("SONY", "Technology"),
      buildCompanyIndustryFact("SONY", "Consumer Electronics"),
    ],
    sectorFacts: [
      buildSectorBenchmarkReturnFact({ sector: "Technology", benchmarkSymbol: "XLK" }),
      buildMoveClassificationFact({ assetSymbol: "AAPL", sector: "Technology" }),
    ],
    financialEvents: [
      buildFinancialEventFixture({ id: "fev:aapl:earnings:1", affectedAssets: ["AAPL"] }),
    ],
    portfolioSymbols: ["AAPL"],
  }),
);

describe("relationship graph queries", () => {
  it("getNode finds a node by id, null otherwise", () => {
    expect(getNode(GRAPH, "asset:aapl")?.key).toBe("AAPL");
    expect(getNode(GRAPH, "asset:zzzz")).toBeNull();
  });

  it("getEdgesByType returns exactly the edges of one type", () => {
    const edges = getEdgesByType(GRAPH, "BELONGS_TO_SECTOR");
    expect(edges).toHaveLength(3);
    expect(edges.every((edge) => edge.type === "BELONGS_TO_SECTOR")).toBe(true);
  });

  it("getRelationshipsForAsset returns every edge touching the asset, either direction", () => {
    const edges = getRelationshipsForAsset(GRAPH, "AAPL");
    const types = new Set(edges.map((edge) => edge.type));
    expect(types.has("BELONGS_TO_SECTOR")).toBe(true);
    expect(types.has("BELONGS_TO_INDUSTRY")).toBe(true);
    expect(types.has("EVENT_AFFECTS_ASSET")).toBe(true);
    expect(types.has("SAME_INDUSTRY")).toBe(true);
    expect(types.has("TRACKS_SECTOR")).toBe(true);
  });

  it("getNeighbors pairs each touching edge with the node on the other end", () => {
    const neighbors = getNeighbors(GRAPH, "asset:aapl");
    expect(neighbors.length).toBeGreaterThan(0);
    for (const { edge, node } of neighbors) {
      expect(edge.from === "asset:aapl" || edge.to === "asset:aapl").toBe(true);
      expect(node.id).not.toBe("asset:aapl");
    }
  });

  it("getSectorForAsset returns the real sector node, null when membership is missing", () => {
    expect(getSectorForAsset(GRAPH, "AAPL")?.key).toBe("Technology");
    expect(getSectorForAsset(GRAPH, "TSLA")).toBeNull();
  });

  it("getEventsForAsset returns only explicitly-resolved events", () => {
    const events = getEventsForAsset(GRAPH, "AAPL");
    expect(events).toHaveLength(1);
    expect(events[0].key).toBe("fev:aapl:earnings:1");
    expect(getEventsForAsset(GRAPH, "MSFT")).toHaveLength(0);
  });

  it("getRelatedAssets orders peers closest-relationship-first (industry before sector)", () => {
    const related = getRelatedAssets(GRAPH, "AAPL");
    expect(related.length).toBe(2);
    expect(related[0].edge.type).toBe("SAME_INDUSTRY");
    expect(related[0].node.key).toBe("SONY");
    expect(related[1].edge.type).toBe("SAME_SECTOR");
    expect(related[1].node.key).toBe("MSFT");
  });

  it("queries are case/whitespace tolerant on the symbol argument", () => {
    expect(getSectorForAsset(GRAPH, " aapl ")?.key).toBe("Technology");
  });
});
