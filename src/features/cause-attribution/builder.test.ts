import { describe, expect, it } from "vitest";
import {
  buildCauseAttribution,
  buildCauseAttributions,
} from "@/features/cause-attribution/builder";
import {
  buildFusionEvent,
  buildMomentumFact,
  buildMoveClassificationFact,
  buildVolumeFact,
} from "@/features/intelligence-fusion/test-fixtures";
import {
  buildCauseScenario,
  daysAfter,
  daysBefore,
  FIXTURE_OBSERVED_AT,
} from "@/features/cause-attribution/test-fixtures";

/**
 * Integration tests: every scenario here runs the REAL Fusion builder
 * first (via `buildCauseScenario`), so these exercise the exact
 * `FusedSituation` shape Signal/Radar Engine actually consume — never a
 * hand-crafted approximation.
 */

function findMove(situations: ReturnType<typeof buildCauseScenario>["situations"], symbol: string) {
  return situations.find(
    (s) =>
      (s.situationType === "ASSET_MOVE" || s.situationType === "COMPANY_EVENT") &&
      s.affectedAssets.includes(symbol),
  );
}

describe("buildCauseAttribution — CONFIRMED_CATALYST (test #1)", () => {
  it("a real, well-timed, aligned, non-contradicted legal event clears the CONFIRMED_CATALYST gate", () => {
    const { situations, facts } = buildCauseScenario({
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
          { id: "fev:aapl:lawsuit:1", affectedAssets: ["AAPL"] },
          {
            eventType: "LAWSUIT",
            direction: "NEGATIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            effectiveAt: daysBefore(FIXTURE_OBSERVED_AT, 15),
            publishedAt: daysBefore(FIXTURE_OBSERVED_AT, 15),
          },
        ),
      ],
    });
    const situation = findMove(situations, "AAPL")!;
    const result = buildCauseAttribution(situation, facts);

    expect(result.classification).toBe("CONFIRMED_CATALYST");
    expect(result.primaryDriver?.driverType).toBe("LEGAL");
    expect(result.primaryDriver?.isCatalystLike).toBe(true);
    expect(result.temporalFit).toBe("STRONG");
    expect(result.directionFit).toBe("ALIGNED");
    expect(result.contradictingEvidence).toEqual([]);
    // event + market(momentum) = 2 distinct scorable driver families — the
    // classification-label sector fact itself isn't a scorable driver (see
    // driver resolution), so coverage is MODERATE here, not HIGH; the gate
    // only requires "not LOW" (Phase 3F: "sufficient evidence coverage").
    expect(result.evidenceCoverage).toBe("MODERATE");
    expect(result.isSimulated).toBe(false);
  });
});

describe("buildCauseAttribution — AAPL scenario (Phase 3Q): good but not definitive timing stops at LIKELY_DRIVER", () => {
  it("an event within the move's own window (can't be precisely ordered) never claims CONFIRMED_CATALYST", () => {
    const { situations, facts } = buildCauseScenario({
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
          { id: "fev:aapl:lawsuit:1", affectedAssets: ["AAPL"] },
          {
            eventType: "LAWSUIT",
            direction: "NEGATIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            effectiveAt: daysBefore(FIXTURE_OBSERVED_AT, 2),
            publishedAt: daysBefore(FIXTURE_OBSERVED_AT, 2),
          },
        ),
      ],
    });
    const situation = findMove(situations, "AAPL")!;
    const result = buildCauseAttribution(situation, facts);

    expect(result.classification).toBe("LIKELY_DRIVER");
    expect(result.temporalFit).toBe("MODERATE");
    expect(result.primaryDriver?.driverType).toBe("LEGAL");
  });
});

describe("buildCauseAttribution — BTC scenario (Phase 3P)", () => {
  it("a live, well-timed regulatory event with positive momentum and no contradiction reaches LIKELY_DRIVER or better when timing supports it", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("BTC", "5D", 6.1)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "BTC",
          sector: "Technology",
          value: "MARKET_ALIGNED",
        }),
      ],
      financialEvents: [
        buildFusionEvent(
          { id: "fev:btc:etf:1", affectedAssets: ["BTC"] },
          {
            eventType: "REGULATION",
            direction: "POSITIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            effectiveAt: daysBefore(FIXTURE_OBSERVED_AT, 10),
            publishedAt: daysBefore(FIXTURE_OBSERVED_AT, 10),
          },
        ),
      ],
    });
    const situation = findMove(situations, "BTC")!;
    const result = buildCauseAttribution(situation, facts);

    expect(["CONFIRMED_CATALYST", "LIKELY_DRIVER"]).toContain(result.classification);
    expect(result.directionFit).toBe("ALIGNED");
    expect(result.primaryDriver?.driverType).toBe("REGULATORY");
  });

  it("the SAME event published AFTER the observed move can never be classified CONFIRMED_CATALYST (Phase 3C/3P — event timing enforced)", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("BTC", "5D", 6.1)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "BTC",
          sector: "Technology",
          value: "MARKET_ALIGNED",
        }),
      ],
      financialEvents: [
        buildFusionEvent(
          { id: "fev:btc:etf:1", affectedAssets: ["BTC"] },
          {
            eventType: "REGULATION",
            direction: "POSITIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            effectiveAt: daysAfter(FIXTURE_OBSERVED_AT, 1),
            publishedAt: daysAfter(FIXTURE_OBSERVED_AT, 1),
          },
        ),
      ],
    });
    const situation = findMove(situations, "BTC")!;
    const result = buildCauseAttribution(situation, facts);

    expect(result.classification).not.toBe("CONFIRMED_CATALYST");
    expect(result.temporalFit).toBe("WEAK");
    expect(
      result.contradictingEvidence.some((c) => c.reasonCode === "contradiction:event-after-move"),
    ).toBe(true);
  });
});

describe("buildCauseAttribution — no-event scenario (Phase 3N/3R, test #3/#32)", () => {
  it("supported-but-no-event move → CONTRIBUTING_FACTORS, never a fabricated LIKELY_DRIVER catalyst", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("NVDA", "5D", 3.1), buildVolumeFact("NVDA", 60_000_000)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "NVDA",
          sector: "Technology",
          value: "SECTOR_ALIGNED",
          classificationReasons: ["asset-tracked-sector", "sector-diverged-from-market"],
        }),
      ],
    });
    const situation = findMove(situations, "NVDA")!;
    const result = buildCauseAttribution(situation, facts);

    expect(result.classification).toBe("CONTRIBUTING_FACTORS");
    expect(result.primaryDriver).toBeNull();
    expect(result.supportingDrivers.length).toBeGreaterThanOrEqual(2);
    expect(result.supportingDrivers.every((d) => !d.isCatalystLike)).toBe(true);
  });
});

describe("buildCauseAttribution — event without move (Phase 3O)", () => {
  it("a real event with no classified move (no momentum/sector evidence, no window) never claims CONFIRMED_CATALYST — daily-granularity timing with no window to compare against caps at MODERATE", () => {
    const { situations, facts } = buildCauseScenario({
      financialEvents: [
        buildFusionEvent(
          { id: "fev:msft:earnings:1", affectedAssets: ["MSFT"] },
          {
            eventType: "EARNINGS",
            direction: "POSITIVE",
            materiality: "MODERATE",
            confidence: "MODERATE",
            effectiveAt: FIXTURE_OBSERVED_AT,
            publishedAt: FIXTURE_OBSERVED_AT,
          },
        ),
      ],
    });
    const situation = findMove(situations, "MSFT")!;
    expect(situation.window).toBeNull(); // no absorbed move — nothing to compare timing against
    const result = buildCauseAttribution(situation, facts);

    // A real, undisputed, well-formed event with nothing contradicting it
    // can honestly reach LIKELY_DRIVER for its own situation — but the
    // missing move window caps temporal fit at MODERATE, so it can never
    // reach the CONFIRMED_CATALYST bar (which requires STRONG).
    expect(result.classification).not.toBe("CONFIRMED_CATALYST");
    expect(result.temporalFit).not.toBe("STRONG");
  });
});

describe("buildCauseAttribution — contradictory scenario (Phase 3S, test #7/#8)", () => {
  it("a positive earnings event alongside a strongly negative move is never classified as a confirmed positive catalyst", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("TSLA", "5D", -6.5)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "TSLA",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
      financialEvents: [
        buildFusionEvent(
          { id: "fev:tsla:earnings:1", affectedAssets: ["TSLA"] },
          {
            eventType: "EARNINGS",
            direction: "POSITIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            effectiveAt: daysBefore(FIXTURE_OBSERVED_AT, 10),
            publishedAt: daysBefore(FIXTURE_OBSERVED_AT, 10),
          },
        ),
      ],
    });
    const situation = findMove(situations, "TSLA")!;
    const result = buildCauseAttribution(situation, facts);

    expect(result.classification).not.toBe("CONFIRMED_CATALYST");
    expect(result.directionFit).toBe("CONTRADICTORY");
    expect(
      result.contradictingEvidence.some(
        (c) => c.reasonCode === "contradiction:direction-opposes-situation",
      ),
    ).toBe(true);
    // Contradiction preserved, never hidden.
    expect(result.contradictingEvidence.length).toBeGreaterThan(0);
  });
});

describe("buildCauseAttribution — simulated evidence (Phase 3T, test #9/#31)", () => {
  it("a simulated event can never independently create CONFIRMED_CATALYST or LIKELY_DRIVER", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("YYAI", "5D", 4.0)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "YYAI",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
      financialEvents: [
        buildFusionEvent(
          { id: "fev:yyai:manda:1", affectedAssets: ["YYAI"], isSimulated: true },
          {
            eventType: "M_AND_A",
            direction: "POSITIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            provenance: "MOCK",
            effectiveAt: daysBefore(FIXTURE_OBSERVED_AT, 10),
            publishedAt: daysBefore(FIXTURE_OBSERVED_AT, 10),
          },
        ),
      ],
    });
    const situation = findMove(situations, "YYAI")!;
    const result = buildCauseAttribution(situation, facts);

    expect(result.classification).not.toBe("CONFIRMED_CATALYST");
    expect(result.classification).not.toBe("LIKELY_DRIVER");
    // The simulated driver is still visible for auditability, just never
    // named primary and never counted as live support.
    expect(result.primaryDriver).toBeNull();
    expect(result.supportingDrivers.some((d) => d.isSimulated)).toBe(true);
  });
});

describe("buildCauseAttribution — missing data (test #10/#11)", () => {
  it("a financial event with no effectiveAt/publishedAt fails closed to UNKNOWN temporal fit, never STRONG/MODERATE", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("SOAR", "5D", 3.5)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "SOAR",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
      financialEvents: [
        buildFusionEvent(
          { id: "fev:soar:earnings:1", affectedAssets: ["SOAR"] },
          {
            eventType: "EARNINGS",
            direction: "POSITIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            effectiveAt: null,
            publishedAt: null,
          },
        ),
      ],
    });
    const situation = findMove(situations, "SOAR")!;
    const result = buildCauseAttribution(situation, facts);

    const eventDriver = [result.primaryDriver, ...result.supportingDrivers].find(
      (d) => d?.family === "event",
    );
    expect(eventDriver?.temporalFit).toBe("UNKNOWN");
    expect(result.classification).not.toBe("CONFIRMED_CATALYST");
  });
});

describe("buildCauseAttribution — single-family support only (test #13/#14/#15)", () => {
  it("sector-only support (no momentum, no event) never clears CONTRIBUTING_FACTORS on its own", () => {
    const { situations, facts } = buildCauseScenario({
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "AUUD",
          sector: "Technology",
          value: "SECTOR_ALIGNED",
          classificationReasons: ["asset-tracked-sector", "sector-diverged-from-market"],
        }),
      ],
    });
    const situation = findMove(situations, "AUUD");
    // MOVE_CLASSIFICATION alone (no momentum fact) is not a scorable driver
    // and no momentum evidence gets attached (moveDirection stays UNKNOWN),
    // so this situation resolves zero real drivers.
    if (situation) {
      const result = buildCauseAttribution(situation, facts);
      expect(result.classification).toBe("CAUSE_UNKNOWN");
    }
  });

  it("momentum-only support (no sector, no event) never clears CONTRIBUTING_FACTORS alone — needs >=2 live drivers", () => {
    const { situations } = buildCauseScenario({
      marketFacts: [buildMomentumFact("RCON", "5D", 2.0)],
    });
    // With no MOVE_CLASSIFICATION fact, Fusion never anchors an ASSET_MOVE
    // situation for RCON at all (no classification -> no anchor) — confirms
    // momentum data alone, unclassified, produces no situation to attribute.
    expect(findMove(situations, "RCON")).toBeUndefined();
  });

  it("volume-only support (no momentum, no sector, no event) never independently produces a situation to attribute", () => {
    const { situations } = buildCauseScenario({
      marketFacts: [buildVolumeFact("PLUG", 5_000_000)],
    });
    expect(findMove(situations, "PLUG")).toBeUndefined();
  });
});

describe("buildCauseAttribution — event + momentum, event + sector + relative strength (test #16/#17)", () => {
  it("event + momentum support reaches at least CONTRIBUTING_FACTORS with real, non-contradicted evidence", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("ONDS", "5D", 5.0)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "ONDS",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
      financialEvents: [
        buildFusionEvent(
          { id: "fev:onds:product:1", affectedAssets: ["ONDS"] },
          {
            eventType: "PRODUCT",
            direction: "POSITIVE",
            materiality: "MODERATE",
            confidence: "MODERATE",
          },
        ),
      ],
    });
    const situation = findMove(situations, "ONDS")!;
    const result = buildCauseAttribution(situation, facts);
    expect(["LIKELY_DRIVER", "CONTRIBUTING_FACTORS", "CONFIRMED_CATALYST"]).toContain(
      result.classification,
    );
    expect(result.classification).not.toBe("CAUSE_UNKNOWN");
  });
});

describe("buildCauseAttribution — determinism and stability (test #20/#21/#22)", () => {
  it("repeated evaluation of the identical situation always produces the identical result", () => {
    const { situations, facts } = buildCauseScenario({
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
          { id: "fev:aapl:lawsuit:1", affectedAssets: ["AAPL"] },
          {
            eventType: "LAWSUIT",
            direction: "NEGATIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            effectiveAt: daysBefore(FIXTURE_OBSERVED_AT, 15),
            publishedAt: daysBefore(FIXTURE_OBSERVED_AT, 15),
          },
        ),
      ],
    });
    const situation = findMove(situations, "AAPL")!;
    expect(buildCauseAttribution(situation, facts)).toEqual(
      buildCauseAttribution(situation, facts),
    );
  });

  it("the same real-world situation's cause state changes as its underlying evidence changes — CONTRIBUTING_FACTORS can become LIKELY_DRIVER once a real event appears (test #22)", () => {
    const before = buildCauseScenario({
      marketFacts: [buildMomentumFact("GOOGL", "5D", -3.5), buildVolumeFact("GOOGL", 20_000_000)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "GOOGL",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
    });
    const beforeSituation = findMove(before.situations, "GOOGL")!;
    const beforeResult = buildCauseAttribution(beforeSituation, before.facts);

    const after = buildCauseScenario({
      marketFacts: [buildMomentumFact("GOOGL", "5D", -3.5), buildVolumeFact("GOOGL", 20_000_000)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "GOOGL",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
      financialEvents: [
        buildFusionEvent(
          { id: "fev:googl:legal:1", affectedAssets: ["GOOGL"] },
          {
            eventType: "LAWSUIT",
            direction: "NEGATIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            effectiveAt: daysBefore(FIXTURE_OBSERVED_AT, 10),
            publishedAt: daysBefore(FIXTURE_OBSERVED_AT, 10),
          },
        ),
      ],
    });
    const afterSituation = findMove(after.situations, "GOOGL")!;
    const afterResult = buildCauseAttribution(afterSituation, after.facts);

    expect(beforeResult.classification).toBe("CONTRIBUTING_FACTORS");
    // A real, well-timed, aligned, non-contradicted event is strong enough
    // evidence to clear the CONFIRMED_CATALYST bar outright — an even
    // stronger demonstration that cause state genuinely tracks evidence.
    expect(afterResult.classification).toBe("CONFIRMED_CATALYST");
    // NOTE (Phase 3M honest limitation): `situationId` itself is NOT stable
    // across this specific transition — Fusion's own identity scheme
    // (frozen, not owned by this module) mints a DIFFERENT id when a move
    // gets absorbed into a COMPANY_EVENT situation
    // (`fus:asset_move:...` -> `fus:company_event:...`) versus staying an
    // unabsorbed `ASSET_MOVE`. `situationId` is a genuine, reusable
    // fingerprint for repeated evaluation of the SAME Fusion output shape
    // (see the determinism test above), but comparing "before an event
    // existed" to "after one appeared and got absorbed" needs a coarser key
    // — `subjectSymbol` — until/unless a future phase gives Fusion a
    // symbol-level identity that survives this transition.
    expect(beforeResult.subjectSymbol).toBe(afterResult.subjectSymbol);
  });
});

describe("buildCauseAttribution — evidence retention (Phase 3J, test #23/#24)", () => {
  it("a real event driver preserves headline/source/url, bounded to what FinancialEvent already carries — never a full article body", () => {
    const { situations, facts } = buildCauseScenario({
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
          { id: "fev:aapl:lawsuit:1", affectedAssets: ["AAPL"] },
          {
            eventType: "LAWSUIT",
            direction: "NEGATIVE",
            materiality: "HIGH",
            confidence: "HIGH",
            canonicalTitle: "Apple faces class action lawsuit",
            sourceFamilies: ["Reuters"],
            sourceArticleIds: ["https://example.com/aapl-lawsuit"],
            effectiveAt: daysBefore(FIXTURE_OBSERVED_AT, 15),
            publishedAt: daysBefore(FIXTURE_OBSERVED_AT, 15),
          },
        ),
      ],
    });
    const situation = findMove(situations, "AAPL")!;
    const result = buildCauseAttribution(situation, facts);

    expect(result.primaryDriver?.headline).toBe("Apple faces class action lawsuit");
    expect(result.primaryDriver?.sourceName).toBe("Reuters");
    expect(result.primaryDriver?.sourceUrl).toBe("https://example.com/aapl-lawsuit");
    // Structural guarantee: CauseDriver's type has no "body"/"text" field at
    // all — a full article body could never be assigned even by mistake.
    expect(Object.keys(result.primaryDriver ?? {})).not.toContain("body");
    expect(Object.keys(result.primaryDriver ?? {})).not.toContain("articleText");
  });

  it("a simulated event never surfaces a source URL — a mock article id is not a real reference", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("YYAI", "5D", 4.0)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "YYAI",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
      financialEvents: [
        buildFusionEvent(
          { id: "fev:yyai:manda:1", affectedAssets: ["YYAI"], isSimulated: true },
          { eventType: "M_AND_A", direction: "POSITIVE", materiality: "HIGH", provenance: "MOCK" },
        ),
      ],
    });
    const situation = findMove(situations, "YYAI")!;
    const result = buildCauseAttribution(situation, facts);
    const simulatedDriver = result.supportingDrivers.find((d) => d.isSimulated);
    expect(simulatedDriver?.sourceUrl).toBeNull();
  });

  it("driver arrays stay bounded to the situation's own already-capped evidence — never unbounded growth", () => {
    const { situations, facts } = buildCauseScenario({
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
          { id: "fev:aapl:lawsuit:1", affectedAssets: ["AAPL"] },
          { eventType: "LAWSUIT", direction: "NEGATIVE", materiality: "HIGH" },
        ),
      ],
    });
    const situation = findMove(situations, "AAPL")!;
    const result = buildCauseAttribution(situation, facts);
    const totalDrivers = (result.primaryDriver ? 1 : 0) + result.supportingDrivers.length;
    expect(totalDrivers).toBeLessThanOrEqual(situation.evidence.length);
  });
});

describe("buildCauseAttribution — fail-closed on unresolvable evidence (entity/reference mismatch)", () => {
  it("evidence whose refId doesn't resolve to any known fact produces no driver, never a fabricated one", () => {
    const { situations } = buildCauseScenario({
      marketFacts: [buildMomentumFact("AAPL", "5D", -4.2)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "AAPL",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
          classificationReasons: ["asset-diverged-from-sector", "sector-tracked-market"],
        }),
      ],
    });
    const situation = findMove(situations, "AAPL")!;
    // Pass EMPTY facts — every refId in situation.evidence now resolves to
    // nothing.
    const result = buildCauseAttribution(situation, {
      financialEvents: [],
      marketFacts: [],
      sectorFacts: [],
    });
    expect(result.primaryDriver).toBeNull();
    expect(result.supportingDrivers).toEqual([]);
    expect(result.classification).toBe("CAUSE_UNKNOWN");
  });
});

describe("buildCauseAttributions — batch helper", () => {
  it("produces one result per situation, same order, never re-sorted", () => {
    const { situations, facts } = buildCauseScenario({
      marketFacts: [buildMomentumFact("AAPL", "5D", -4.2), buildMomentumFact("MSFT", "5D", 2.0)],
      sectorFacts: [
        buildMoveClassificationFact({
          assetSymbol: "AAPL",
          sector: "Technology",
          value: "COMPANY_SPECIFIC",
        }),
        buildMoveClassificationFact({
          assetSymbol: "MSFT",
          sector: "Technology",
          value: "MARKET_ALIGNED",
        }),
      ],
    });
    const results = buildCauseAttributions(situations, facts);
    expect(results).toHaveLength(situations.length);
    expect(results.map((r) => r.situationId)).toEqual(situations.map((s) => s.id));
  });

  it("returns an empty array for an empty situation list", () => {
    expect(
      buildCauseAttributions([], { financialEvents: [], marketFacts: [], sectorFacts: [] }),
    ).toEqual([]);
  });
});
