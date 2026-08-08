import { describe, expect, it } from "vitest";
import {
  buildNodeId,
  buildRelationshipGraph,
  CORRELATION_EDGE_MIN_ABS,
  MAX_GRAPH_NODES,
  MAX_PEER_EDGES_PER_ASSET,
} from "@/features/relationship-graph/builder";
import {
  buildCompanyIndustryFact,
  buildCompanySectorFact,
  buildCorrelationFact,
  buildFinancialEventFixture,
  buildGraphInput,
  buildMacroFactFixture,
  buildMoveClassificationFact,
  buildSectorBenchmarkReturnFact,
  buildSectorVsMarketFact,
} from "@/features/relationship-graph/test-fixtures";

describe("buildRelationshipGraph — identity and determinism", () => {
  it("produces deterministic node and edge ids", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({ companyFacts: [buildCompanySectorFact("AAPL", "Technology")] }),
    );
    const asset = graph.nodes.find((node) => node.kind === "ASSET")!;
    const sector = graph.nodes.find((node) => node.kind === "SECTOR")!;
    expect(asset.id).toBe("asset:aapl");
    expect(sector.id).toBe("sector:technology");
    expect(graph.edges[0].id).toBe("belongs_to_sector:asset:aapl:sector:technology");
  });

  it("is input-order independent — shuffled fact arrays produce an identical graph", () => {
    const input = buildGraphInput({
      companyFacts: [
        buildCompanySectorFact("AAPL", "Technology"),
        buildCompanySectorFact("MSFT", "Technology"),
        buildCompanyIndustryFact("AAPL", "Consumer Electronics"),
      ],
      sectorFacts: [
        buildSectorVsMarketFact({ sector: "Technology" }),
        buildSectorBenchmarkReturnFact({ sector: "Technology", benchmarkSymbol: "XLK" }),
        buildMoveClassificationFact({ assetSymbol: "AAPL", sector: "Technology" }),
      ],
      marketFacts: [buildCorrelationFact("AAPL", 0.8)],
      macroFacts: [buildMacroFactFixture("FED_FUNDS_RATE")],
      financialEvents: [buildFinancialEventFixture({ id: "fev:aapl:earnings:1" })],
      portfolioSymbols: ["AAPL"],
    });
    const reversed = buildGraphInput({
      companyFacts: [...input.companyFacts].reverse(),
      sectorFacts: [...input.sectorFacts].reverse(),
      marketFacts: [...input.marketFacts].reverse(),
      macroFacts: [...input.macroFacts].reverse(),
      financialEvents: [...input.financialEvents].reverse(),
      portfolioSymbols: [...input.portfolioSymbols].reverse(),
    });
    expect(buildRelationshipGraph(input)).toEqual(buildRelationshipGraph(reversed));
  });

  it("is repeatable — identical input always produces an identical graph", () => {
    const input = buildGraphInput({
      companyFacts: [buildCompanySectorFact("AAPL", "Technology")],
      portfolioSymbols: ["AAPL"],
    });
    expect(buildRelationshipGraph(input)).toEqual(buildRelationshipGraph(input));
  });

  it("deduplicates nodes — the same entity referenced by many facts appears once", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: [
          buildCompanySectorFact("AAPL", "Technology"),
          buildCompanySectorFact("MSFT", "Technology"),
        ],
      }),
    );
    expect(graph.nodes.filter((node) => node.id === "sector:technology")).toHaveLength(1);
  });

  it("deduplicates edges — the same relationship re-established by several facts becomes one edge with merged sourceRefs", () => {
    const windows = ["5D", "20D", "60D", "120D"] as const;
    const graph = buildRelationshipGraph(
      buildGraphInput({
        sectorFacts: windows.map((window) =>
          buildSectorBenchmarkReturnFact({ sector: "Technology", benchmarkSymbol: "XLK", window }),
        ),
      }),
    );
    const benchmarkEdges = graph.edges.filter((edge) => edge.type === "BENCHMARKED_BY");
    expect(benchmarkEdges).toHaveLength(1);
    expect(benchmarkEdges[0].sourceRefs).toHaveLength(4);
  });
});

describe("buildRelationshipGraph — taxonomy membership (5C)", () => {
  it("creates real sector and industry membership edges citing the establishing CompanyFacts", () => {
    const sectorFact = buildCompanySectorFact("AAPL", "Technology");
    const industryFact = buildCompanyIndustryFact("AAPL", "Consumer Electronics");
    const graph = buildRelationshipGraph(
      buildGraphInput({ companyFacts: [sectorFact, industryFact] }),
    );

    const sectorEdge = graph.edges.find((edge) => edge.type === "BELONGS_TO_SECTOR")!;
    expect(sectorEdge.sourceRefs).toEqual([sectorFact.id]);
    const industryEdge = graph.edges.find((edge) => edge.type === "BELONGS_TO_INDUSTRY")!;
    expect(industryEdge.sourceRefs).toEqual([industryFact.id]);
    expect(industryEdge.to).toBe("industry:consumer-electronics");
  });

  it("missing taxonomy stays missing — an asset with no CompanyFacts gets a node but no membership/peer edges (AssetCategory is never consulted)", () => {
    const graph = buildRelationshipGraph(buildGraphInput({ portfolioSymbols: ["BTC", "GLD"] }));
    expect(graph.nodes.filter((node) => node.kind === "ASSET")).toHaveLength(2);
    expect(graph.edges).toHaveLength(0);
  });

  it("Phase 5 audit fix: crypto/cash/ETF holdings never enter the sector/peer graph path, even mixed into a real portfolio with a genuine equity peer group", () => {
    // Only the two real operating companies (AAPL/MSFT) have real
    // CompanyFacts this run — exactly what `fact-builder.ts`'s Fix 1
    // exclusion (crypto/cash/commodity assetTypes + known ETF/sector-
    // benchmark symbols) guarantees upstream: no CompanyFact SECTOR/
    // INDUSTRY is ever built for BTC, CASH, or a held ETF like SPY.
    const graph = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: [
          buildCompanySectorFact("AAPL", "Technology"),
          buildCompanySectorFact("MSFT", "Technology"),
        ],
        portfolioSymbols: ["AAPL", "MSFT", "BTC", "CASH", "SPY"],
      }),
    );

    // The real equity peer relationship still forms normally.
    expect(graph.edges.filter((edge) => edge.type === "SAME_SECTOR")).toHaveLength(1);
    expect(
      graph.edges.filter(
        (edge) => edge.type === "BELONGS_TO_SECTOR" || edge.type === "BELONGS_TO_INDUSTRY",
      ),
    ).toHaveLength(2);

    // BTC/CASH/SPY get a plain ASSET node each (the guaranteed base of the
    // known universe) but touch ZERO sector/industry/peer edges.
    for (const symbol of ["btc", "cash", "spy"]) {
      const nodeId = `asset:${symbol}`;
      expect(graph.nodes.some((node) => node.id === nodeId)).toBe(true);
      expect(graph.edges.some((edge) => edge.from === nodeId || edge.to === nodeId)).toBe(false);
    }
  });
});

describe("buildRelationshipGraph — peers (bounded, real taxonomy only)", () => {
  it("connects assets sharing a real industry with SAME_INDUSTRY, citing both facts", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: [
          buildCompanyIndustryFact("AAPL", "Consumer Electronics"),
          buildCompanyIndustryFact("SONY", "Consumer Electronics"),
        ],
      }),
    );
    const peer = graph.edges.find((edge) => edge.type === "SAME_INDUSTRY")!;
    expect(peer).toBeDefined();
    expect(peer.from).toBe("asset:aapl");
    expect(peer.to).toBe("asset:sony");
    expect(peer.sourceRefs).toHaveLength(2);
  });

  it("connects same-sector different-industry assets with SAME_SECTOR only", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: [
          buildCompanySectorFact("AAPL", "Technology"),
          buildCompanyIndustryFact("AAPL", "Consumer Electronics"),
          buildCompanySectorFact("MSFT", "Technology"),
          buildCompanyIndustryFact("MSFT", "Software—Infrastructure"),
        ],
      }),
    );
    expect(graph.edges.filter((edge) => edge.type === "SAME_SECTOR")).toHaveLength(1);
    expect(graph.edges.filter((edge) => edge.type === "SAME_INDUSTRY")).toHaveLength(0);
  });

  it("never doubles a same-industry pair with a SAME_SECTOR edge", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: [
          buildCompanySectorFact("AAPL", "Technology"),
          buildCompanyIndustryFact("AAPL", "Consumer Electronics"),
          buildCompanySectorFact("SONY", "Technology"),
          buildCompanyIndustryFact("SONY", "Consumer Electronics"),
        ],
      }),
    );
    expect(graph.edges.filter((edge) => edge.type === "SAME_INDUSTRY")).toHaveLength(1);
    expect(graph.edges.filter((edge) => edge.type === "SAME_SECTOR")).toHaveLength(0);
  });

  it("enforces the per-asset peer cap deterministically", () => {
    const symbols = ["AA", "BB", "CC", "DD", "EE", "FF", "GG", "HH"];
    const graph = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: symbols.map((symbol) => buildCompanyIndustryFact(symbol, "Semiconductors")),
      }),
    );
    const peerCountBySymbol = new Map<string, number>();
    for (const edge of graph.edges.filter((e) => e.type === "SAME_INDUSTRY")) {
      for (const nodeId of [edge.from, edge.to]) {
        peerCountBySymbol.set(nodeId, (peerCountBySymbol.get(nodeId) ?? 0) + 1);
      }
    }
    for (const count of peerCountBySymbol.values()) {
      expect(count).toBeLessThanOrEqual(MAX_PEER_EDGES_PER_ASSET);
    }
    // Deterministic: same input twice → same admitted pairs.
    const again = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: symbols.map((symbol) => buildCompanyIndustryFact(symbol, "Semiconductors")),
      }),
    );
    expect(again.edges).toEqual(graph.edges);
  });

  it("emits no peer edge when taxonomy is insufficient", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: [buildCompanyIndustryFact("AAPL", "Consumer Electronics")],
        portfolioSymbols: ["AAPL", "TSLA"],
      }),
    );
    expect(graph.edges.filter((edge) => edge.type === "SAME_INDUSTRY")).toHaveLength(0);
    expect(graph.edges.filter((edge) => edge.type === "SAME_SECTOR")).toHaveLength(0);
  });
});

describe("buildRelationshipGraph — sector relationships (5F conversion)", () => {
  it("creates the sector→benchmark relationship from SECTOR_BENCHMARK_RETURN facts", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        sectorFacts: [
          buildSectorBenchmarkReturnFact({ sector: "Technology", benchmarkSymbol: "XLK" }),
        ],
      }),
    );
    const edge = graph.edges.find((e) => e.type === "BENCHMARKED_BY")!;
    expect(edge.from).toBe("sector:technology");
    expect(edge.to).toBe("asset:xlk");
  });

  it("converts MOVE_CLASSIFICATION reasons into tracking/divergence edges — never recomputed", () => {
    const fact = buildMoveClassificationFact({
      assetSymbol: "AAPL",
      sector: "Technology",
      value: "SECTOR_ALIGNED",
      classificationReasons: ["asset-tracked-sector", "sector-diverged-from-market"],
    });
    const graph = buildRelationshipGraph(
      buildGraphInput({
        sectorFacts: [fact, buildSectorVsMarketFact({ sector: "Technology" })],
      }),
    );
    const tracks = graph.edges.find((e) => e.type === "TRACKS_SECTOR")!;
    expect(tracks.from).toBe("asset:aapl");
    expect(tracks.window).toBe("5D");
    expect(tracks.sourceRefs).toEqual([fact.id]);
    const diverges = graph.edges.find((e) => e.type === "DIVERGES_FROM_MARKET")!;
    expect(diverges.from).toBe("sector:technology");
    expect(diverges.to).toBe("market:spx");
  });

  it("emits no market-anchored edge when no market benchmark fact established a MARKET identity", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            classificationReasons: ["asset-tracked-sector", "sector-tracked-market"],
          }),
        ],
      }),
    );
    expect(graph.edges.find((e) => e.type === "TRACKS_SECTOR")).toBeDefined();
    expect(graph.edges.find((e) => e.type === "TRACKS_MARKET")).toBeUndefined();
  });

  it("an UNKNOWN classification (insufficient-data) produces no tracking edges at all", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "UNKNOWN",
            classificationReasons: ["insufficient-data"],
          }),
        ],
      }),
    );
    expect(
      graph.edges.filter((e) => e.type.startsWith("TRACKS") || e.type.startsWith("DIVERGES")),
    ).toHaveLength(0);
  });
});

describe("buildRelationshipGraph — correlation (5B)", () => {
  it("asserts CORRELATED_WITH only at or above the magnitude threshold, carrying the real coefficient", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        marketFacts: [
          buildCorrelationFact("AAPL", 0.82),
          buildCorrelationFact("GLD", CORRELATION_EDGE_MIN_ABS - 0.05),
        ],
      }),
    );
    const edges = graph.edges.filter((e) => e.type === "CORRELATED_WITH");
    expect(edges).toHaveLength(1);
    expect(edges[0].from).toBe("asset:aapl");
    expect(edges[0].strength).toBe(0.82);
  });

  it("includes strong negative correlation — divergence magnitude is a relationship too", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({ marketFacts: [buildCorrelationFact("GLD", -0.7)] }),
    );
    expect(graph.edges.find((e) => e.type === "CORRELATED_WITH")?.strength).toBe(-0.7);
  });
});

describe("buildRelationshipGraph — events (5D)", () => {
  it("links an event to each explicitly-resolved affected asset", () => {
    const event = buildFinancialEventFixture({
      id: "fev:aapl:earnings:1",
      affectedAssets: ["AAPL", "MSFT"],
    });
    const graph = buildRelationshipGraph(buildGraphInput({ financialEvents: [event] }));
    const edges = graph.edges.filter((e) => e.type === "EVENT_AFFECTS_ASSET");
    expect(edges).toHaveLength(2);
    expect(edges.every((e) => e.sourceRefs.includes(event.id))).toBe(true);
  });

  it("an event with no resolved entity gets a node but no fabricated edges", () => {
    const event = buildFinancialEventFixture({ id: "fev:na:unclassified:1", affectedAssets: [] });
    const graph = buildRelationshipGraph(buildGraphInput({ financialEvents: [event] }));
    expect(graph.nodes.find((node) => node.kind === "EVENT")).toBeDefined();
    expect(graph.edges).toHaveLength(0);
  });

  it("expresses no causality — event edges carry only explicit resolution refs, no direction/price fields", () => {
    const event = buildFinancialEventFixture({ id: "fev:aapl:earnings:1" });
    const graph = buildRelationshipGraph(buildGraphInput({ financialEvents: [event] }));
    const edge = graph.edges.find((e) => e.type === "EVENT_AFFECTS_ASSET")!;
    expect(edge.strength).toBeNull();
    expect(edge.sourceRefs).toEqual([event.id]);
  });
});

describe("buildRelationshipGraph — macro (5E, non-causal)", () => {
  it("anchors macro context to the MARKET node only — never to an individual asset", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({
        macroFacts: [buildMacroFactFixture("FED_FUNDS_RATE"), buildMacroFactFixture("CPI_YOY")],
        sectorFacts: [buildSectorVsMarketFact({ sector: "Technology" })],
        portfolioSymbols: ["AAPL"],
      }),
    );
    const macroEdges = graph.edges.filter((e) => e.type === "MACRO_CONTEXT");
    expect(macroEdges).toHaveLength(2);
    for (const edge of macroEdges) {
      expect(edge.from).toBe("market:spx");
      expect(edge.from.startsWith("asset:")).toBe(false);
      expect(edge.to.startsWith("macro:")).toBe(true);
    }
  });

  it("macro nodes exist standalone when no MARKET identity was established this run", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({ macroFacts: [buildMacroFactFixture("FED_FUNDS_RATE")] }),
    );
    expect(graph.nodes.find((node) => node.kind === "MACRO")).toBeDefined();
    expect(graph.edges.filter((e) => e.type === "MACRO_CONTEXT")).toHaveLength(0);
  });
});

describe("buildRelationshipGraph — provenance and simulation integrity", () => {
  it("a relationship from a simulated source stays simulated", () => {
    const event = buildFinancialEventFixture({ id: "fev:mock:1", isSimulated: true });
    const graph = buildRelationshipGraph(buildGraphInput({ financialEvents: [event] }));
    const edge = graph.edges.find((e) => e.type === "EVENT_AFFECTS_ASSET")!;
    expect(edge.isSimulated).toBe(true);
    expect(edge.provenance).toBe("MOCK");
  });

  it("fails closed when live and simulated sources merge into one edge", () => {
    const live = buildMoveClassificationFact({
      assetSymbol: "AAPL",
      sector: "Technology",
      classificationReasons: ["asset-tracked-sector"],
    });
    const simulated = {
      ...buildMoveClassificationFact({
        assetSymbol: "AAPL",
        sector: "Technology",
        classificationReasons: ["asset-tracked-sector"],
        isSimulated: true,
      }),
      id: "sector:move_classification:duplicate-source",
    };
    const graph = buildRelationshipGraph(buildGraphInput({ sectorFacts: [live, simulated] }));
    const edge = graph.edges.find((e) => e.type === "TRACKS_SECTOR")!;
    expect(edge.sourceRefs).toHaveLength(2);
    expect(edge.isSimulated).toBe(true);
    expect(edge.provenance).not.toBe("LIVE");
  });

  it("a relationship established purely from real data stays LIVE", () => {
    const graph = buildRelationshipGraph(
      buildGraphInput({ companyFacts: [buildCompanySectorFact("AAPL", "Technology")] }),
    );
    const edge = graph.edges.find((e) => e.type === "BELONGS_TO_SECTOR")!;
    expect(edge.provenance).toBe("LIVE");
    expect(edge.isSimulated).toBe(false);
  });
});

describe("buildRelationshipGraph — caps and truncation", () => {
  it("truncates deterministically past MAX_GRAPH_NODES and never leaves a dangling edge", () => {
    const manySymbols = Array.from(
      { length: MAX_GRAPH_NODES + 50 },
      (_, i) => `SYM${String(i).padStart(4, "0")}`,
    );
    const graph = buildRelationshipGraph(buildGraphInput({ portfolioSymbols: manySymbols }));
    expect(graph.nodes).toHaveLength(MAX_GRAPH_NODES);
    expect(graph.truncated).toBe(true);
    const surviving = new Set(graph.nodes.map((node) => node.id));
    for (const edge of graph.edges) {
      expect(surviving.has(edge.from)).toBe(true);
      expect(surviving.has(edge.to)).toBe(true);
    }
    // Deterministic: same overflow twice → same surviving prefix.
    const again = buildRelationshipGraph(
      buildGraphInput({ portfolioSymbols: [...manySymbols].reverse() }),
    );
    expect(again.nodes).toEqual(graph.nodes);
  });

  it("an untruncated graph reports truncated: false", () => {
    const graph = buildRelationshipGraph(buildGraphInput({ portfolioSymbols: ["AAPL"] }));
    expect(graph.truncated).toBe(false);
  });
});

describe("buildRelationshipGraph — personalization stays relevance-only", () => {
  it("portfolio/watchlist membership appears only as ASSET personalContext, never as an edge, and never changes objective edges", () => {
    const withContext = buildRelationshipGraph(
      buildGraphInput({
        companyFacts: [buildCompanySectorFact("AAPL", "Technology")],
        portfolioSymbols: ["AAPL"],
        watchlistSymbols: ["AAPL"],
      }),
    );
    const withoutContext = buildRelationshipGraph(
      buildGraphInput({ companyFacts: [buildCompanySectorFact("AAPL", "Technology")] }),
    );

    expect(withContext.edges).toEqual(withoutContext.edges);

    const assetWithContext = withContext.nodes.find((n) => n.id === "asset:aapl")!;
    expect(assetWithContext.personalContext).toEqual({ isHolding: true, isWatchlisted: true });
    const assetWithout = withoutContext.nodes.find((n) => n.id === "asset:aapl")!;
    expect(assetWithout.personalContext).toEqual({ isHolding: false, isWatchlisted: false });

    const nonAssetNodes = withContext.nodes.filter((n) => n.kind !== "ASSET");
    for (const node of nonAssetNodes) expect(node.personalContext).toBeNull();
  });
});

describe("buildRelationshipGraph — zero I/O", () => {
  it("builds an empty graph from empty input with no environment/network dependency at all", () => {
    const graph = buildRelationshipGraph(buildGraphInput());
    expect(graph.nodes).toEqual([]);
    expect(graph.edges).toEqual([]);
    expect(graph.truncated).toBe(false);
  });
});

describe("buildNodeId", () => {
  it("slugs keys deterministically", () => {
    expect(buildNodeId("SECTOR", "Consumer Cyclical")).toBe("sector:consumer-cyclical");
    expect(buildNodeId("ASSET", "AAPL")).toBe("asset:aapl");
  });
});
