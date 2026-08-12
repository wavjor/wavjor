import { describe, expect, it } from "vitest";
import {
  buildFusedSituations,
  MAX_FUSED_SITUATIONS,
  MAX_MACRO_CONTEXT_FACTS,
} from "@/features/intelligence-fusion/builder";
import { buildRelationshipGraph } from "@/features/relationship-graph/builder";
import {
  buildCompanySectorFact,
  buildFusionEvent,
  buildFusionInput,
  buildMacroFactFixture,
  buildMomentumFact,
  buildMoveClassificationFact,
  buildNumericCompanyFact,
  buildSectorBenchmarkReturnFact,
  buildSectorVsMarketFact,
  buildSignalFixture,
  buildVolumeFact,
} from "@/features/intelligence-fusion/test-fixtures";
import type { FusionFactsInput } from "@/features/intelligence-fusion/builder";

/** The canonical merge scenario: AAPL has a classified company-specific down-move AND exactly one live event — the phase's "should become ONE AAPL situation" example. */
function mergeScenario(overrides: Partial<FusionFactsInput> = {}): FusionFactsInput {
  return buildFusionInput({
    marketFacts: [buildMomentumFact("AAPL", "5D", -4.2)],
    sectorFacts: [
      buildMoveClassificationFact({
        assetSymbol: "AAPL",
        sector: "Technology",
        value: "COMPANY_SPECIFIC",
        classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
      }),
    ],
    financialEvents: [
      buildFusionEvent(
        { id: "fev:aapl:earnings:1", affectedAssets: ["AAPL"] },
        { direction: "NEGATIVE", materiality: "HIGH" },
      ),
    ],
    ...overrides,
  });
}

describe("buildFusedSituations — identity and determinism", () => {
  it("produces deterministic ids and subject keys", () => {
    const situations = buildFusedSituations(mergeScenario());
    expect(situations).toHaveLength(1);
    expect(situations[0].id).toBe("fus:company_event:asset:AAPL:event:fev:aapl:earnings:1");
    expect(situations[0].subjectKey).toBe("asset:AAPL:event:fev:aapl:earnings:1");
  });

  it("is input-order independent", () => {
    const input = buildFusionInput({
      marketFacts: [buildMomentumFact("AAPL", "5D", -4.2), buildMomentumFact("MSFT", "5D", 2)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "AAPL",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
        buildMoveClassificationFact({
          assetSymbol: "MSFT",
          sector: "Technology",
          value: "MARKET_ALIGNED",
        }),
      ],
      financialEvents: [buildFusionEvent({ id: "fev:b" }), buildFusionEvent({ id: "fev:a" })],
      macroFacts: [buildMacroFactFixture("FED_FUNDS_RATE", { trend: "RISING" })],
    });
    const reversed: FusionFactsInput = {
      ...input,
      marketFacts: [...input.marketFacts].reverse(),
      sectorFacts: [...input.sectorFacts].reverse(),
      financialEvents: [...input.financialEvents].reverse(),
      macroFacts: [...input.macroFacts].reverse(),
    };
    expect(buildFusedSituations(input)).toEqual(buildFusedSituations(reversed));
  });

  it("is repeatable", () => {
    const input = mergeScenario();
    expect(buildFusedSituations(input)).toEqual(buildFusedSituations(input));
  });

  it("dedupes duplicate evidence — the same fact supplied twice counts once", () => {
    const momentum = buildMomentumFact("AAPL", "5D", -4.2);
    const situations = buildFusedSituations(
      mergeScenario({ marketFacts: [momentum, { ...momentum }] }),
    );
    const refIds = situations[0].evidence.map((item) => item.refId);
    expect(new Set(refIds).size).toBe(refIds.length);
  });
});

describe("buildFusedSituations — one real situation once (Rule #1)", () => {
  it("merges a classified move with its single live event into ONE situation", () => {
    const situations = buildFusedSituations(mergeScenario());
    expect(situations).toHaveLength(1);
    const [situation] = situations;
    expect(situation.situationType).toBe("COMPANY_EVENT");
    expect(situation.scope).toBe("COMPANY_SPECIFIC");
    // Both the event AND the movement evidence live in the one situation.
    expect(situation.supportingEventIds).toContain("fev:aapl:earnings:1");
    expect(situation.supportingFactIds.length).toBeGreaterThan(0);
  });

  it("keeps genuinely different events separate — and the move stays its own situation when attribution is ambiguous", () => {
    const situations = buildFusedSituations(
      mergeScenario({
        financialEvents: [
          buildFusionEvent({ id: "fev:aapl:earnings:1", affectedAssets: ["AAPL"] }),
          buildFusionEvent(
            { id: "fev:aapl:lawsuit:1", affectedAssets: ["AAPL"] },
            { eventType: "LAWSUIT", canonicalTitle: "Apple faces class action lawsuit" },
          ),
        ],
      }),
    );
    const eventSituations = situations.filter((s) => s.situationType === "COMPANY_EVENT");
    const moveSituations = situations.filter((s) => s.situationType === "ASSET_MOVE");
    expect(eventSituations).toHaveLength(2);
    expect(moveSituations).toHaveLength(1);
    // The unabsorbed move links both events as CO_OCCURRING evidence.
    expect(moveSituations[0].supportingEventIds).toHaveLength(2);
  });

  it("an absorbed move never also emits a separate ASSET_MOVE situation", () => {
    const situations = buildFusedSituations(mergeScenario());
    expect(situations.filter((s) => s.situationType === "ASSET_MOVE")).toHaveLength(0);
  });
});

describe("buildFusedSituations — facts do not become causes (Rule #2)", () => {
  it("event + move co-occurrence is CO_OCCURRING with explicit causality uncertainty, never causal", () => {
    const [situation] = buildFusedSituations(mergeScenario());
    const movementEvidence = situation.evidence.filter(
      (item) => item.family === "market" || item.family === "sector",
    );
    expect(movementEvidence.length).toBeGreaterThan(0);
    for (const item of movementEvidence) expect(item.association).toBe("CO_OCCURRING");
    expect(situation.uncertaintyReasons).toContain("event-move-causality-not-established");
  });

  it("no association vocabulary value expresses causation", () => {
    const [situation] = buildFusedSituations(mergeScenario());
    for (const item of situation.evidence) {
      expect(["CONFIRMED_RELATIONSHIP", "CO_OCCURRING", "CONTEXT_ONLY"]).toContain(
        item.association,
      );
    }
  });
});

describe("buildFusedSituations — scope sourced from 5F (Rule #4)", () => {
  const scopes = [
    ["COMPANY_SPECIFIC", "COMPANY_SPECIFIC"],
    ["SECTOR_ALIGNED", "SECTOR_LEVEL"],
    ["MARKET_ALIGNED", "MARKET_LEVEL"],
    ["MIXED", "MIXED"],
  ] as const;

  for (const [classification, expectedScope] of scopes) {
    it(`maps 5F ${classification} to ${expectedScope} without recomputing`, () => {
      const situations = buildFusedSituations(
        buildFusionInput({
          // An extreme momentum value that would NOT match the classification
          // if Fusion recomputed scope from returns — proving 5F is trusted.
          marketFacts: [buildMomentumFact("AAPL", "5D", -25)],
          sectorFacts: [
            buildMoveClassificationFact({
              assetSymbol: "AAPL",
              sector: "Technology",
              value: classification,
            }),
          ],
        }),
      );
      const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
      expect(move.scope).toBe(expectedScope);
    });
  }

  it("MIXED classification records a SCOPE_MISMATCH tension", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "MIXED",
          }),
        ],
      }),
    );
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    expect(move.conflicts.some((c) => c.type === "SCOPE_MISMATCH")).toBe(true);
  });
});

describe("buildFusedSituations — events enrich, never override (Rule #5)", () => {
  it("preserves a direction mismatch as tension while keeping both directions", () => {
    const situations = buildFusedSituations(
      mergeScenario({
        marketFacts: [buildMomentumFact("AAPL", "5D", 6)], // positive move
        financialEvents: [
          buildFusionEvent(
            { id: "fev:aapl:earnings:1", affectedAssets: ["AAPL"] },
            { direction: "NEGATIVE" },
          ),
        ],
      }),
    );
    const [situation] = situations;
    // Anchor (event) direction survives; the move's own direction survives
    // on its evidence — nothing is "corrected".
    expect(situation.direction).toBe("NEGATIVE");
    const momentumEvidence = situation.evidence.find((item) => item.family === "market")!;
    expect(momentumEvidence.direction).toBe("POSITIVE");
    expect(situation.conflicts.some((c) => c.type === "DIRECTION_MISMATCH")).toBe(true);
  });

  it("flags TIME_MISMATCH when an associated event's timing is not established as current", () => {
    const situations = buildFusedSituations(
      mergeScenario({
        financialEvents: [
          buildFusionEvent(
            { id: "fev:aapl:earnings:1", affectedAssets: ["AAPL"] },
            { novelty: "UNKNOWN" },
          ),
        ],
      }),
    );
    expect(situations[0].conflicts.some((c) => c.type === "TIME_MISMATCH")).toBe(true);
  });
});

describe("buildFusedSituations — macro is context (Rule #6)", () => {
  it("attaches bounded, CONTEXT_ONLY macro facts to MARKET_MOVE situations only", () => {
    const macroFacts = [
      buildMacroFactFixture("FED_FUNDS_RATE", { trend: "RISING" }),
      buildMacroFactFixture("CPI_YOY", { id: "macro:cpi_yoy:2026-07-01", trend: "ACCELERATING" }),
      buildMacroFactFixture("UNEMPLOYMENT_RATE", { id: "macro:unemployment_rate:2026-07-01" }),
      buildMacroFactFixture("REAL_GDP", { id: "macro:real_gdp:2026-07-01" }),
      buildMacroFactFixture("TREASURY_YIELD_10Y", { id: "macro:treasury_yield_10y:2026-07-01" }),
    ];
    const situations = buildFusedSituations(
      buildFusionInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
        ],
        macroFacts,
      }),
    );
    const market = situations.find((s) => s.situationType === "MARKET_MOVE")!;
    const macroEvidence = market.evidence.filter((item) => item.family === "macro");
    expect(macroEvidence.length).toBeLessThanOrEqual(MAX_MACRO_CONTEXT_FACTS);
    for (const item of macroEvidence) expect(item.association).toBe("CONTEXT_ONLY");

    const assetMove = situations.find((s) => s.situationType === "ASSET_MOVE");
    if (assetMove) {
      expect(assetMove.evidence.filter((item) => item.family === "macro")).toHaveLength(0);
    }
  });

  it("asset situations never carry macro evidence", () => {
    const situations = buildFusedSituations(
      mergeScenario({
        macroFacts: [buildMacroFactFixture("FED_FUNDS_RATE", { trend: "RISING" })],
      }),
    );
    const eventSituation = situations.find((s) => s.situationType === "COMPANY_EVENT")!;
    expect(eventSituation.evidence.filter((item) => item.family === "macro")).toHaveLength(0);
  });

  it("a macro fact with a real shift anchors its own non-causal MACRO_SHIFT situation", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        macroFacts: [
          buildMacroFactFixture("FED_FUNDS_RATE", { trend: "RISING" }),
          buildMacroFactFixture("CPI_YOY", { id: "macro:cpi_yoy:2026-07-01", trend: "STABLE" }),
        ],
      }),
    );
    expect(situations).toHaveLength(1);
    expect(situations[0].situationType).toBe("MACRO_SHIFT");
    expect(situations[0].subjectKey).toBe("macro:FED_FUNDS_RATE:2026-07-01");
    // Non-causal: no affected assets, no market-direction claim.
    expect(situations[0].affectedAssets).toEqual([]);
    expect(situations[0].direction).toBe("UNKNOWN");
  });
});

describe("buildFusedSituations — company facts (Rule #7)", () => {
  it("attaches only the policy-relevant fundamentals to an earnings event", () => {
    const situations = buildFusedSituations(
      mergeScenario({
        companyFacts: [
          buildNumericCompanyFact("AAPL", "REVENUE_GROWTH", 0.12),
          buildNumericCompanyFact("AAPL", "GROSS_MARGIN", 0.44),
          buildNumericCompanyFact("AAPL", "PB", 40), // NOT in the EARNINGS table
        ],
      }),
    );
    const [situation] = situations;
    const companyRefs = situation.evidence.filter((item) => item.family === "company");
    expect(companyRefs.map((item) => item.refId).sort()).toEqual([
      "company:gross_margin:AAPL:2026-08-09",
      "company:revenue_growth:AAPL:2026-08-09",
    ]);
    for (const item of companyRefs) expect(item.association).toBe("CONTEXT_ONLY");
  });

  it("a plain price move never carries fundamentals", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "COMPANY_SPECIFIC",
          }),
        ],
        companyFacts: [buildNumericCompanyFact("AAPL", "PE", 30)],
      }),
    );
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    expect(move.evidence.filter((item) => item.family === "company")).toHaveLength(0);
  });
});

describe("buildFusedSituations — sector/market situations and graph consumption (Rule #10)", () => {
  it("builds a SECTOR_MOVE from the 5G divergence edges without recomputing", () => {
    const sectorFacts = [
      buildMoveClassificationFact({
        assetSymbol: "AAPL",
        sector: "Technology",
        value: "SECTOR_ALIGNED",
        classificationReasons: ["asset-tracked-sector", "sector-diverged-from-market"],
      }),
      buildSectorVsMarketFact({ sector: "Technology" }),
      buildSectorBenchmarkReturnFact({ sector: "Technology", benchmarkSymbol: "XLK" }),
    ];
    const companyFacts = [buildCompanySectorFact("AAPL", "Technology")];
    const graph = buildRelationshipGraph({
      marketFacts: [],
      companyFacts,
      financialEvents: [],
      macroFacts: [],
      sectorFacts,
      portfolioSymbols: ["AAPL"],
      watchlistSymbols: [],
      observedAt: "2026-08-09T12:00:00.000Z",
    });
    const situations = buildFusedSituations(
      buildFusionInput({ sectorFacts, companyFacts, relationshipGraph: graph }),
    );
    const sectorMove = situations.find((s) => s.situationType === "SECTOR_MOVE")!;
    expect(sectorMove).toBeDefined();
    expect(sectorMove.scope).toBe("SECTOR_LEVEL");
    expect(sectorMove.supportingRelationshipEdgeIds.length).toBeGreaterThan(0);
    expect(sectorMove.affectedAssets).toContain("AAPL");
    // The sector ETF's own positive return gives the situation direction.
    expect(sectorMove.direction).toBe("POSITIVE");
  });

  it("builds one MARKET_MOVE when 5F classified assets market-aligned", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
          buildMoveClassificationFact({
            assetSymbol: "MSFT",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
        ],
      }),
    );
    const marketMoves = situations.filter((s) => s.situationType === "MARKET_MOVE");
    expect(marketMoves).toHaveLength(1);
    expect(marketMoves[0].affectedAssets).toEqual(["AAPL", "MSFT"]);
    expect(marketMoves[0].scope).toBe("MARKET_LEVEL");
  });
});

describe("buildFusedSituations — simulation (Rule #13)", () => {
  it("a situation anchored by a simulated event is simulated, fail-closed", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        financialEvents: [buildFusionEvent({ id: "fev:mock:1", isSimulated: true })],
      }),
    );
    expect(situations[0].isSimulated).toBe(true);
    expect(situations[0].provenance).toBe("MOCK");
  });

  it("a live move with an attached simulated event stays live, with the simulated evidence individually flagged", () => {
    const situations = buildFusedSituations(
      mergeScenario({
        financialEvents: [
          buildFusionEvent({ id: "fev:mock:1", affectedAssets: ["AAPL"], isSimulated: true }),
        ],
      }),
    );
    // Simulated events never absorb the move — it stays its own live situation.
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    expect(move.isSimulated).toBe(false);
    const simulatedEvidence = move.evidence.find((item) => item.refId === "fev:mock:1")!;
    expect(simulatedEvidence.isSimulated).toBe(true);
  });

  it("Phase 5 audit fix: a live event absorbs the move while a co-occurring simulated event on the SAME asset stays a separate, individually-flagged situation", () => {
    const liveEvent = buildFusionEvent(
      { id: "fev:aapl:earnings:1", affectedAssets: ["AAPL"], isSimulated: false },
      { direction: "NEGATIVE", materiality: "HIGH" },
    );
    const simulatedEvent = buildFusionEvent(
      { id: "fev:aapl:mock:1", affectedAssets: ["AAPL"], isSimulated: true },
      { direction: "NEGATIVE", materiality: "MODERATE", canonicalTitle: "Apple sample chatter" },
    );
    const situations = buildFusedSituations(
      mergeScenario({ financialEvents: [liveEvent, simulatedEvent] }),
    );

    // The live event absorbed the move — no separate ASSET_MOVE situation.
    expect(situations.filter((s) => s.situationType === "ASSET_MOVE")).toHaveLength(0);

    const liveSituation = situations.find((s) => s.supportingEventIds.includes(liveEvent.id))!;
    const simulatedSituation = situations.find((s) =>
      s.supportingEventIds.includes(simulatedEvent.id),
    )!;
    expect(liveSituation.id).not.toBe(simulatedSituation.id);

    // The live situation carries the movement evidence AND stays live/truthful.
    expect(liveSituation.isSimulated).toBe(false);
    expect(liveSituation.provenance).toBe("LIVE");
    expect(liveSituation.evidence.some((item) => item.family === "market")).toBe(true);
    expect(liveSituation.evidence.every((item) => item.refId !== simulatedEvent.id)).toBe(true);

    // The simulated event's own situation is simulated and carries NO
    // movement evidence at all — it never absorbed the move, so it can
    // never contaminate the live situation's truth or confidence.
    expect(simulatedSituation.isSimulated).toBe(true);
    expect(simulatedSituation.provenance).toBe("MOCK");
    expect(simulatedSituation.evidence.some((item) => item.family === "market")).toBe(false);
    expect(simulatedSituation.evidence.some((item) => item.family === "sector")).toBe(false);
  });

  it("simulated evidence never increases confidence", () => {
    const withSimulatedEvent = buildFusedSituations(
      mergeScenario({
        financialEvents: [
          buildFusionEvent({ id: "fev:mock:1", affectedAssets: ["AAPL"], isSimulated: true }),
        ],
      }),
    ).find((s) => s.situationType === "ASSET_MOVE")!;
    const withoutEvent = buildFusedSituations(mergeScenario({ financialEvents: [] })).find(
      (s) => s.situationType === "ASSET_MOVE",
    )!;

    const diversityReason = (reasons: string[]) =>
      reasons.find((reason) => reason.startsWith("bonus:live-family-diversity"));
    expect(diversityReason(withSimulatedEvent.confidence.reasons)).toEqual(
      diversityReason(withoutEvent.confidence.reasons),
    );
  });
});

describe("buildFusedSituations — missing data and uncertainty (Rule #14)", () => {
  it("a company-specific move with no explanatory event records an EVIDENCE_GAP, not a negative claim", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        marketFacts: [buildMomentumFact("AAPL", "5D", -8)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "COMPANY_SPECIFIC",
          }),
        ],
      }),
    );
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    expect(move.conflicts.some((c) => c.type === "EVIDENCE_GAP")).toBe(true);
    expect(move.uncertaintyReasons).toContain("no-explanatory-event");
  });

  it("a missing momentum fact yields UNKNOWN direction with an explicit uncertainty reason", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "SECTOR_ALIGNED",
          }),
        ],
      }),
    );
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    expect(move.direction).toBe("UNKNOWN");
    expect(move.uncertaintyReasons).toContain("movement-direction-unavailable");
  });
});

describe("buildFusedSituations — novelty (Rule #15)", () => {
  it("reuses event novelty for event situations, UNKNOWN everywhere else", () => {
    const situations = buildFusedSituations(
      mergeScenario({
        financialEvents: [
          buildFusionEvent(
            { id: "fev:aapl:earnings:1", affectedAssets: ["AAPL"] },
            { novelty: "NEW" },
          ),
          buildFusionEvent({ id: "fev:aapl:lawsuit:1", affectedAssets: ["AAPL"] }),
        ],
      }),
    );
    for (const situation of situations) {
      if (situation.situationType === "COMPANY_EVENT") {
        expect(["NEW", "UPDATE", "UNKNOWN"]).toContain(situation.novelty);
      } else {
        expect(situation.novelty).toBe("UNKNOWN");
      }
    }
  });
});

describe("buildFusedSituations — researchNeed", () => {
  it("RECOMMENDED for an unexplained company-specific divergence", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "COMPANY_SPECIFIC",
          }),
        ],
      }),
    );
    expect(situations.find((s) => s.situationType === "ASSET_MOVE")!.researchNeed).toBe(
      "RECOMMENDED",
    );
  });

  it("OPTIONAL when a co-occurring event leaves causality unresolved", () => {
    const [situation] = buildFusedSituations(mergeScenario());
    expect(situation.researchNeed).toBe("OPTIONAL");
  });

  it("NONE for a routine market-aligned move", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        marketFacts: [buildMomentumFact("AAPL", "5D", 2)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
        ],
      }),
    );
    expect(situations.find((s) => s.situationType === "ASSET_MOVE")!.researchNeed).toBe("NONE");
  });
});

describe("buildFusedSituations — signals as additive evidence (Rule #9)", () => {
  it("attaches matching evaluator signals as CONTEXT_ONLY evidence", () => {
    const situations = buildFusedSituations(mergeScenario(), [buildSignalFixture("AAPL")]);
    const [situation] = situations;
    expect(situation.supportingSignalIds).toEqual(["sig:test:AAPL"]);
    const signalEvidence = situation.evidence.find((item) => item.family === "signal")!;
    expect(signalEvidence.association).toBe("CONTEXT_ONLY");
  });
});

describe("buildFusedSituations — caps and truncation", () => {
  it("caps total situations deterministically at MAX_FUSED_SITUATIONS", () => {
    const events = Array.from({ length: MAX_FUSED_SITUATIONS + 5 }, (_, i) =>
      buildFusionEvent({
        id: `fev:evt:${String(i).padStart(2, "0")}`,
        affectedAssets: [`SYM${i}`],
      }),
    );
    const situations = buildFusedSituations(buildFusionInput({ financialEvents: events }));
    expect(situations).toHaveLength(MAX_FUSED_SITUATIONS);
    // Deterministic under reversal.
    const reversed = buildFusedSituations(
      buildFusionInput({ financialEvents: [...events].reverse() }),
    );
    expect(reversed).toEqual(situations);
  });

  it("empty input produces no situations — never a fabricated one", () => {
    expect(buildFusedSituations(buildFusionInput())).toEqual([]);
  });
});

describe("buildFusedSituations — partial provider failure (Phase 5 audit fix)", () => {
  it("preserves available truth and reports missing evidence when other fact families are unavailable, never fabricating consistency", () => {
    // Market + sector classification + a live event all succeeded this run;
    // company facts AND macro facts are BOTH unavailable — simulating two
    // independent provider-family failures in the same request (e.g. no
    // company-fundamentals fetch succeeded for this holding, and FRED is
    // unconfigured).
    const situations = buildFusedSituations(
      buildFusionInput({
        marketFacts: [buildMomentumFact("AAPL", "5D", -6.5)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "COMPANY_SPECIFIC",
            classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
          }),
        ],
        financialEvents: [
          buildFusionEvent(
            { id: "fev:aapl:earnings:1", affectedAssets: ["AAPL"] },
            { direction: "NEGATIVE", materiality: "HIGH" },
          ),
        ],
        companyFacts: [],
        macroFacts: [],
      }),
    );

    const situation = situations.find((s) => s.affectedAssets.includes("AAPL"))!;
    expect(situation).toBeDefined();

    // Available truth is preserved exactly — the real scope/direction from
    // the succeeding families survive untouched.
    expect(situation.scope).toBe("COMPANY_SPECIFIC");
    expect(situation.direction).toBe("NEGATIVE");
    expect(situation.evidence.some((item) => item.family === "market")).toBe(true);
    expect(situation.evidence.some((item) => item.family === "sector")).toBe(true);
    expect(situation.evidence.some((item) => item.family === "event")).toBe(true);

    // The unavailable families contribute NO fabricated evidence — never a
    // company/macro fact that doesn't exist, and no attempt to paper over
    // the gap with an invented value.
    expect(situation.evidence.some((item) => item.family === "company")).toBe(false);
    expect(situation.evidence.some((item) => item.family === "macro")).toBe(false);

    // A partial failure degrades gracefully — the situation is still fully
    // usable from what IS available, not blocked or nulled out.
    expect(situation.importance.score).toBeGreaterThan(0);
    expect(situation.confidence.score).toBeGreaterThan(0);
  });
});

describe("buildFusedSituations — VOLUME evidence (Market Intelligence V2 Phase 2)", () => {
  it("attaches a symbol's VOLUME fact to its ASSET_MOVE situation as its own 'volume' family, distinct from 'market'", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        marketFacts: [buildMomentumFact("NVDA", "5D", 0.4), buildVolumeFact("NVDA", 42_000_000)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "NVDA",
            sector: "Technology",
            value: "SECTOR_ALIGNED",
            classificationReasons: ["asset-tracked-sector", "sector-diverged-from-market"],
          }),
        ],
      }),
    );
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    expect(move).toBeDefined();
    const volumeEvidence = move.evidence.find((item) => item.family === "volume");
    expect(volumeEvidence).toBeDefined();
    expect(volumeEvidence!.refId).toBe(buildVolumeFact("NVDA", 42_000_000).id);
    // Still real, independently-countable evidence families alongside it.
    expect(move.evidence.some((item) => item.family === "market")).toBe(true);
    expect(move.evidence.some((item) => item.family === "sector")).toBe(true);
  });

  it("a symbol with no VOLUME fact gets no volume evidence — missing stays missing, never fabricated (early-setup primitive test #20 — no support means no evidence)", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        marketFacts: [buildMomentumFact("AAPL", "5D", -1)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
        ],
      }),
    );
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    expect(move.evidence.some((item) => item.family === "volume")).toBe(false);
  });

  it("early-setup primitive: a small price move with momentum + volume + sector + event evidence all connect on ONE situation, each as an independently-countable family (test #19)", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        marketFacts: [buildMomentumFact("NVDA", "5D", 0.4), buildVolumeFact("NVDA", 65_000_000)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "NVDA",
            sector: "Technology",
            value: "SECTOR_ALIGNED",
            classificationReasons: ["asset-tracked-sector", "sector-diverged-from-market"],
          }),
        ],
        financialEvents: [
          buildFusionEvent(
            { id: "fev:nvda:earnings:1", affectedAssets: ["NVDA"] },
            { direction: "POSITIVE", materiality: "MODERATE" },
          ),
        ],
      }),
    );

    // Absorbed into the one COMPANY_EVENT situation (the single-live-event
    // absorption rule) — this IS "connect momentum + volume + sector +
    // event evidence" for one real situation, not four disconnected facts.
    expect(situations).toHaveLength(1);
    const [situation] = situations;
    const familiesPresent = new Set(situation.evidence.map((item) => item.family));
    expect(familiesPresent).toEqual(new Set(["market", "volume", "sector", "event"]));
    // Real, independent-family diversity credit — not collapsed to one.
    expect(
      situation.confidence.reasons.some((r) => r.startsWith("bonus:live-family-diversity")),
    ).toBe(true);
  });

  it("momentum + volume together on one situation count as exactly 2 distinct families for diversity — never inflated by how many evidence items exist within them (Phase 2H anti-overcount)", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        marketFacts: [buildMomentumFact("MSFT", "5D", 1), buildVolumeFact("MSFT", 30_000_000)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "MSFT",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
        ],
      }),
    );
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    const familiesPresent = new Set(move.evidence.map((item) => item.family));
    // Exactly 3 real, distinct families here: market (momentum), volume,
    // sector (the classification itself) — never collapsed, never inflated.
    expect(familiesPresent).toEqual(new Set(["market", "volume", "sector"]));
    const diversityReason = move.confidence.reasons.find((r) =>
      r.startsWith("bonus:live-family-diversity"),
    );
    expect(diversityReason).toBe("bonus:live-family-diversity=3");
  });

  it("volume evidence preserves observedAt, the raw refId back to the source fact, and real (LIVE) provenance (tests #22-24)", () => {
    const volumeFact = buildVolumeFact("NVDA", 65_000_000);
    const situations = buildFusedSituations(
      buildFusionInput({
        marketFacts: [buildMomentumFact("NVDA", "5D", 0.4), volumeFact],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "NVDA",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
        ],
      }),
    );
    const move = situations.find((s) => s.situationType === "ASSET_MOVE")!;
    const volumeEvidence = move.evidence.find((item) => item.family === "volume")!;
    expect(volumeEvidence.refId).toBe(volumeFact.id);
    expect(volumeEvidence.provenance).toBe("LIVE");
    expect(volumeEvidence.isSimulated).toBe(false);
    // observedAt lives on the situation itself (Fusion's own "one clock per
    // request" discipline) — real for every situation this builder emits.
    expect(move.observedAt).toBeTruthy();
  });
});
