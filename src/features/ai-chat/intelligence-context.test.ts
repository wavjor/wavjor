import { describe, expect, it } from "vitest";
import {
  buildAskIntelligenceContext,
  classifyAskQuery,
  deriveDataLimitations,
  extractQueriedSymbols,
  MAX_ASK_FACTS_PER_SITUATION,
  MAX_ASK_FUSED_SITUATIONS,
  selectAskSituations,
} from "@/features/ai-chat/intelligence-context";
import {
  buildFusedSituations,
  buildFusedSituationsResult,
  MAX_FUSED_SITUATIONS,
} from "@/features/intelligence-fusion/builder";
import {
  buildFusionEvent,
  buildFusionInput,
  buildMacroFactFixture,
  buildMomentumFact,
  buildMoveClassificationFact,
} from "@/features/intelligence-fusion/test-fixtures";
import type { FusedSituationsResult } from "@/features/intelligence-fusion/types";

/** Scenario A — AAPL down strongly, sector/market flat, no explanatory event. */
function companySpecificMoveSituations(): FusedSituationsResult {
  return buildFusedSituationsResult(
    buildFusionInput({
      marketFacts: [buildMomentumFact("AAPL", "5D", -8.3)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "AAPL",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
      holdings: [{ symbol: "AAPL", weightPercent: 22 }],
    }),
  );
}

/** Scenario C — AAPL down with a single co-occurring negative live event. */
function eventCoOccurrenceSituations(): FusedSituationsResult {
  return buildFusedSituationsResult(
    buildFusionInput({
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
    }),
  );
}

const INTERNAL_JARGON = [
  "COMPANY_SPECIFIC",
  "SECTOR_ALIGNED",
  "MARKET_ALIGNED",
  "DIRECTION_MISMATCH",
  "EVIDENCE_GAP",
  "MOVE_CLASSIFICATION",
  "subjectKey",
  "sourceRefs",
  "researchNeed",
  "RECOMMENDED",
  "CO_OCCURRING",
  "FusedSituation",
  "fus:",
];

describe("extractQueriedSymbols / classifyAskQuery", () => {
  it("extracts only known symbols, word-bounded and case-insensitive", () => {
    expect(extractQueriedSymbols("Why is aapl down today?", ["AAPL", "MSFT"])).toEqual(["AAPL"]);
    expect(extractQueriedSymbols("What about AAPL?", ["AAPL"])).toEqual(["AAPL"]);
    // Substring inside a word never matches.
    expect(extractQueriedSymbols("The AAPLE harvest", ["AAPL"])).toEqual([]);
    // Unknown symbols are never extracted.
    expect(extractQueriedSymbols("Why is ZZZZ down?", ["AAPL"])).toEqual([]);
  });

  it("requires exact case for single-character symbols", () => {
    expect(extractQueriedSymbols("what a day", ["A"])).toEqual([]);
    expect(extractQueriedSymbols("Is A moving?", ["A"])).toEqual(["A"]);
  });

  it("classifies the practical query classes deterministically", () => {
    expect(classifyAskQuery("Why is AAPL down?", ["AAPL"])).toBe("ASSET");
    expect(classifyAskQuery("What is happening in the market?", [])).toBe("MARKET");
    expect(classifyAskQuery("What does CPI mean for my portfolio?", [])).toBe("MACRO");
    expect(classifyAskQuery("How is my portfolio doing?", [])).toBe("PORTFOLIO");
    expect(classifyAskQuery("hello there", [])).toBe("GENERAL_WAVJOR");
  });
});

describe("selectAskSituations — ranking", () => {
  it("prioritizes the explicitly queried asset over higher-importance situations", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        financialEvents: [
          buildFusionEvent(
            { id: "fev:msft:e:1", affectedAssets: ["MSFT"] },
            { materiality: "HIGH" },
          ),
          buildFusionEvent(
            { id: "fev:tsla:e:1", affectedAssets: ["TSLA"] },
            { materiality: "LOW", canonicalTitle: "Tesla update" },
          ),
        ],
      }),
    );
    const { selected } = selectAskSituations(situations, "Why is TSLA down?");
    expect(selected[0].affectedAssets).toContain("TSLA");
  });

  it("prioritizes holdings over watchlist over unrelated for general questions", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        financialEvents: [
          buildFusionEvent({ id: "fev:aaa:1", affectedAssets: ["AAA"] }),
          buildFusionEvent({ id: "fev:bbb:1", affectedAssets: ["BBB"] }),
          buildFusionEvent({ id: "fev:ccc:1", affectedAssets: ["CCC"] }),
        ],
        holdings: [{ symbol: "BBB", weightPercent: 10 }],
        watchlistSymbols: ["CCC"],
      }),
    );
    const { selected } = selectAskSituations(situations, "What should I know today?");
    expect(selected[0].affectedAssets).toContain("BBB"); // holding first
    expect(selected[1].affectedAssets).toContain("CCC"); // watchlist second
  });

  it("boosts market/macro situations for market and macro questions", () => {
    const situations = buildFusedSituations(
      buildFusionInput({
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
        ],
        financialEvents: [
          buildFusionEvent(
            { id: "fev:aapl:e:1", affectedAssets: ["AAPL"] },
            { materiality: "HIGH" },
          ),
        ],
        macroFacts: [buildMacroFactFixture("FED_FUNDS_RATE", { trend: "RISING" })],
        holdings: [{ symbol: "AAPL", weightPercent: 50 }],
      }),
    );
    const market = selectAskSituations(situations, "What is happening in the market?");
    expect(["MARKET_MOVE", "SECTOR_MOVE", "MACRO_SHIFT"]).toContain(
      market.selected[0].situationType,
    );

    const macro = selectAskSituations(situations, "What is the Fed doing with interest rates?");
    // The top pick must carry macro substance — either the macro shift
    // itself, or the market situation that holds the macro context facts.
    const top = macro.selected[0];
    expect(
      top.situationType === "MACRO_SHIFT" || top.evidence.some((item) => item.family === "macro"),
    ).toBe(true);
  });

  it("caps selection and stays deterministic under input reordering", () => {
    const events = Array.from({ length: 8 }, (_, i) =>
      buildFusionEvent({ id: `fev:evt:${i}`, affectedAssets: [`SYM${i}`] }),
    );
    const situations = buildFusedSituations(buildFusionInput({ financialEvents: events }));
    const forward = selectAskSituations(situations, "anything new?");
    const reversed = selectAskSituations([...situations].reverse(), "anything new?");
    expect(forward.selected.length).toBeLessThanOrEqual(MAX_ASK_FUSED_SITUATIONS);
    expect(forward.selected).toEqual(reversed.selected);
  });
});

describe("buildAskIntelligenceContext — translation", () => {
  it("scenario A: company-specific move without an event becomes explicit uncertainty + research suggestion", () => {
    const scenarioA = companySpecificMoveSituations();
    const { situations } = buildAskIntelligenceContext({
      fusedSituations: scenarioA.situations,
      meta: scenarioA.meta,
      question: "Why is AAPL down?",
    });
    const [situation] = situations;
    expect(situation.subject).toBe("AAPL");
    expect(situation.scope).toContain("specific to AAPL");
    expect(
      situation.cautions.some((caution) =>
        caution.includes("enough evidence to establish the reason"),
      ),
    ).toBe(true);
    expect(situation.researchSuggestion).toContain("Research run");
    expect(situation.researchSuggestion).toContain("start");
  });

  it("scenario B: a market-aligned move stays a market explanation with no research push", () => {
    const scenarioB = buildFusedSituationsResult(
      buildFusionInput({
        marketFacts: [buildMomentumFact("AAPL", "5D", -3.1)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "MARKET_ALIGNED",
          }),
        ],
      }),
    );
    const { situations } = buildAskIntelligenceContext({
      fusedSituations: scenarioB.situations,
      meta: scenarioB.meta,
      question: "Why is AAPL down?",
    });
    const assetSituation = situations.find((s) => s.subject === "AAPL")!;
    expect(assetSituation.scope).toContain("in line with the broader market");
    expect(assetSituation.researchSuggestion).toBeNull();
  });

  it("scenario C: a co-occurring event carries the causality caution — never 'caused'", () => {
    const scenarioC = eventCoOccurrenceSituations();
    const { situations } = buildAskIntelligenceContext({
      fusedSituations: scenarioC.situations,
      meta: scenarioC.meta,
      question: "Why did AAPL fall?",
    });
    const [situation] = situations;
    expect(
      situation.cautions.some((caution) =>
        caution.includes("does not establish that it caused the move"),
      ),
    ).toBe(true);
    // No affirmative causal claim anywhere OUTSIDE the negated caution —
    // facts/scope never say "because"/"caused".
    for (const line of [...situation.facts, situation.scope ?? ""]) {
      expect(line).not.toMatch(/\b(because|caused)\b/i);
    }
  });

  it("scenario D: a simulated event is labeled sample data, never verified news", () => {
    const scenarioD = buildFusedSituationsResult(
      buildFusionInput({
        financialEvents: [buildFusionEvent({ id: "fev:mock:1", isSimulated: true })],
      }),
    );
    const { situations, dataLimitations } = buildAskIntelligenceContext({
      fusedSituations: scenarioD.situations,
      meta: scenarioD.meta,
      question: "Any news on AAPL?",
    });
    expect(situations[0].dataState).toBe("sample");
    expect(situations[0].eventDataState).toBe("sample");
    expect(situations[0].facts.some((fact) => fact.includes("illustrative sample data"))).toBe(
      true,
    );
    expect(
      dataLimitations.some((line) => line.includes("Never present these events as verified news")),
    ).toBe(true);
  });

  it("scenario F: eventDataState stays 'none' when a situation has no event-family evidence at all", () => {
    const scenarioA = companySpecificMoveSituations();
    const { situations } = buildAskIntelligenceContext({
      fusedSituations: scenarioA.situations,
      meta: scenarioA.meta,
      question: "Why is AAPL down?",
    });
    expect(situations[0].eventDataState).toBe("none");
  });

  it("scenario G: eventDataState is 'live' for a genuinely live co-occurring event", () => {
    const scenarioC = eventCoOccurrenceSituations();
    const { situations } = buildAskIntelligenceContext({
      fusedSituations: scenarioC.situations,
      meta: scenarioC.meta,
      question: "Why did AAPL fall?",
    });
    expect(situations[0].eventDataState).toBe("live");
  });

  it("copies numeric values exactly — never recomputed", () => {
    const scenarioA = companySpecificMoveSituations();
    const { situations } = buildAskIntelligenceContext({
      fusedSituations: scenarioA.situations,
      meta: scenarioA.meta,
      question: "Why is AAPL down?",
    });
    expect(situations[0].facts.some((fact) => fact.includes("-8.3%"))).toBe(true);
  });

  it("copies portfolio weight exactly into the personal note, framed as relevance not severity", () => {
    const scenarioA = companySpecificMoveSituations();
    const { situations } = buildAskIntelligenceContext({
      fusedSituations: scenarioA.situations,
      meta: scenarioA.meta,
      question: "Why is AAPL down?",
    });
    expect(situations[0].personalNote).toContain("about 22% of your portfolio");
    expect(situations[0].personalNote).toContain("not how significant");
  });

  it("personal relevance never alters objective importance or confidence", () => {
    const withHolding = companySpecificMoveSituations();
    const without = buildFusedSituationsResult(
      buildFusionInput({
        marketFacts: [buildMomentumFact("AAPL", "5D", -8.3)],
        sectorFacts: [
          buildMoveClassificationFact({
            assetSymbol: "AAPL",
            sector: "Technology",
            value: "COMPANY_SPECIFIC",
            classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
          }),
        ],
      }),
    );
    const held = buildAskIntelligenceContext({
      fusedSituations: withHolding.situations,
      meta: withHolding.meta,
      question: "AAPL?",
    }).situations[0];
    const unheld = buildAskIntelligenceContext({
      fusedSituations: without.situations,
      meta: without.meta,
      question: "AAPL?",
    }).situations[0];
    expect(held.importance).toBe(unheld.importance);
    expect(held.confidence).toBe(unheld.confidence);
    expect(held.personalNote).not.toBeNull();
    expect(unheld.personalNote).toBeNull();
  });

  it("exposes no internal engine jargon or raw dumps anywhere", () => {
    const scenarioA = companySpecificMoveSituations();
    const scenarioC = eventCoOccurrenceSituations();
    const output = buildAskIntelligenceContext({
      fusedSituations: [...scenarioA.situations, ...scenarioC.situations],
      meta: {
        hasVerifiedLiveEventEvidence:
          scenarioA.meta.hasVerifiedLiveEventEvidence ||
          scenarioC.meta.hasVerifiedLiveEventEvidence,
        hasSimulatedEventEvidence:
          scenarioA.meta.hasSimulatedEventEvidence || scenarioC.meta.hasSimulatedEventEvidence,
        hasMacroEvidence: scenarioA.meta.hasMacroEvidence || scenarioC.meta.hasMacroEvidence,
      },
      question: "Why is AAPL down?",
    });
    const serialized = JSON.stringify(output);
    for (const jargon of INTERNAL_JARGON) {
      expect(serialized).not.toContain(jargon);
    }
    // No situation ever carries more than the fact cap — no re-expanded raw arrays.
    for (const situation of output.situations) {
      expect(situation.facts.length).toBeLessThanOrEqual(MAX_ASK_FACTS_PER_SITUATION);
    }
  });

  it("is repeatable", () => {
    const scenarioC = eventCoOccurrenceSituations();
    const first = buildAskIntelligenceContext({
      fusedSituations: scenarioC.situations,
      meta: scenarioC.meta,
      question: "Why did AAPL fall?",
    });
    const second = buildAskIntelligenceContext({
      fusedSituations: scenarioC.situations,
      meta: scenarioC.meta,
      question: "Why did AAPL fall?",
    });
    expect(first).toEqual(second);
  });
});

describe("deriveDataLimitations — honesty directives", () => {
  it("scenario E: no macro data yields an explicit no-macro directive", () => {
    const limitations = deriveDataLimitations(companySpecificMoveSituations().meta);
    expect(limitations.some((line) => line.includes("no current macroeconomic figures"))).toBe(
      true,
    );
  });

  it("no events at all yields the no-verified-news directive", () => {
    const limitations = deriveDataLimitations(companySpecificMoveSituations().meta);
    expect(limitations.some((line) => line.includes("no verified news"))).toBe(true);
  });

  it("a live event clears the news directives", () => {
    const limitations = deriveDataLimitations(eventCoOccurrenceSituations().meta);
    expect(limitations.some((line) => line.toLowerCase().includes("news"))).toBe(false);
  });

  it("macro evidence clears the macro directive", () => {
    const { meta } = buildFusedSituationsResult(
      buildFusionInput({
        macroFacts: [buildMacroFactFixture("FED_FUNDS_RATE", { trend: "RISING" })],
      }),
    );
    const limitations = deriveDataLimitations(meta);
    expect(limitations.some((line) => line.includes("macroeconomic"))).toBe(false);
  });

  it("empty fusion output (fusion unavailable) still yields honest directives, never a crash", () => {
    const limitations = deriveDataLimitations({
      hasVerifiedLiveEventEvidence: false,
      hasSimulatedEventEvidence: false,
      hasMacroEvidence: false,
    });
    expect(limitations.length).toBeGreaterThan(0);
    const context = buildAskIntelligenceContext({
      fusedSituations: [],
      meta: {
        hasVerifiedLiveEventEvidence: false,
        hasSimulatedEventEvidence: false,
        hasMacroEvidence: false,
      },
      question: "hello",
    });
    expect(context.situations).toEqual([]);
  });
});

describe("Fusion truncation vs. Ask honesty (Phase 5 audit fix)", () => {
  it("meta reflects live event evidence even when the one live situation is truncated away by MAX_FUSED_SITUATIONS", () => {
    // 12 simulated, HIGH-materiality events outrank one real, LOW-materiality
    // live event on importance — the live one is truncated out of `situations`.
    const simulatedEvents = Array.from({ length: MAX_FUSED_SITUATIONS }, (_, i) =>
      buildFusionEvent(
        {
          id: `fev:sim:${String(i).padStart(2, "0")}`,
          affectedAssets: [`SIM${i}`],
          isSimulated: true,
        },
        { materiality: "HIGH" },
      ),
    );
    const liveEvent = buildFusionEvent(
      { id: "fev:live:only", affectedAssets: ["LIVEX"], isSimulated: false },
      { materiality: "LOW" },
    );

    const { situations, meta } = buildFusedSituationsResult(
      buildFusionInput({ financialEvents: [...simulatedEvents, liveEvent] }),
    );

    expect(situations).toHaveLength(MAX_FUSED_SITUATIONS);
    expect(situations.every((situation) => !situation.affectedAssets.includes("LIVEX"))).toBe(true);

    // The fix: meta is computed BEFORE truncation, so it still knows live
    // evidence existed even though it's absent from `situations`.
    expect(meta.hasVerifiedLiveEventEvidence).toBe(true);

    const limitations = deriveDataLimitations(meta);
    expect(limitations.some((line) => line.toLowerCase().includes("no verified news"))).toBe(false);
  });
});
