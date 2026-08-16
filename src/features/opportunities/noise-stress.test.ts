import { describe, expect, it } from "vitest";
import { detectCheapWatchChange, isHeavyWorkWarranted } from "@/features/background-orchestration/cheap-watch";
import type { CheapWatchEntry } from "@/features/background-orchestration/types";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import { buildRadarSituationRecordFixture } from "@/features/thesis-lifecycle/test-fixtures";
import { buildDecisionGuidanceAssessment, buildPersonalRelevanceAssessmentForRecord } from "@/features/discovery-feed/test-fixtures";
import { getOpportunitiesFeedForUser } from "@/features/opportunities/service";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Wavjor Radar Expansion section 33 — proves the pipeline stays quiet under
 * high raw volume, measured at the two real gates that actually exist:
 *
 * 1. MATERIALITY (`cheap-watch.ts`'s real `detectCheapWatchChange`/
 *    `isHeavyWorkWarranted` — the actual production gate, not a stand-in):
 *    many small/noisy price wobbles must NOT all read as heavy-work-
 *    warranted.
 * 2. RADAR FUSION (`fusion.ts`'s `applyRadarFusion`, exercised via the real
 *    `getOpportunitiesFeedForUser()`): many real, persisted, cross-type
 *    signals for the same handful of symbols must collapse into few
 *    canonical opportunities, not one card per signal.
 *
 * NOT exercised here (by design, not oversight): `radar-engine/identity.ts`'s
 * own pre-persistence dedup — that layer prevents a near-duplicate
 * situation from ever becoming a second persisted row in the first place,
 * upstream of everything this test seeds directly into the repository; it
 * already has its own dedicated test coverage in `identity.test.ts`.
 */

const USER_A = "11111111-1111-4111-8111-111111111111";

function noisyQuote(symbol: string, price: number): CheapWatchEntry {
  return { symbol, price, changePercent: 0, observedAt: "2026-08-17T14:00:00.000Z", isSimulated: false };
}

function record(overrides: Partial<RadarSituationRecord> = {}): RadarSituationRecord {
  return buildRadarSituationRecordFixture({
    decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 40, actionConfidenceScore: 40 }),
    personalRelevance: buildPersonalRelevanceAssessmentForRecord(),
    ...overrides,
  });
}

describe("Noise stress test — materiality gate (Wavjor Radar Expansion section 33)", () => {
  it("40 symbols with only sub-threshold wobble produce ZERO heavy-work-warranted signals", () => {
    const previousEntries = Array.from({ length: 40 }, (_, i) => noisyQuote(`SYM${i}`, 100));
    const currentEntries = Array.from({ length: 40 }, (_, i) => noisyQuote(`SYM${i}`, 100 * (1 + (i % 5) * 0.001)));

    const outcome = detectCheapWatchChange({
      scopeKey: "stress-test",
      previous: { scopeKey: "stress-test", entries: previousEntries, capturedAt: "2026-08-17T13:45:00.000Z" },
      entries: currentEntries,
      evaluatedAt: "2026-08-17T14:00:00.000Z",
    });

    const heavyWarrantedCount = outcome.symbolChanges.filter((c) => isHeavyWorkWarranted(c.changeClass)).length;
    expect(heavyWarrantedCount).toBe(0);
  });

  it("out of 40 symbols, only the genuinely large movers (>=2%) pass the materiality gate", () => {
    const previousEntries = Array.from({ length: 40 }, (_, i) => noisyQuote(`SYM${i}`, 100));
    // 5 of 40 get a real, meaningful/urgent move; the rest stay noise.
    const currentEntries = Array.from({ length: 40 }, (_, i) => {
      if (i < 3) return noisyQuote(`SYM${i}`, 100 * 1.03); // +3% -> MEANINGFUL
      if (i < 5) return noisyQuote(`SYM${i}`, 100 * 1.07); // +7% -> URGENT
      return noisyQuote(`SYM${i}`, 100 * (1 + (i % 3) * 0.001)); // noise
    });

    const outcome = detectCheapWatchChange({
      scopeKey: "stress-test-2",
      previous: { scopeKey: "stress-test-2", entries: previousEntries, capturedAt: "2026-08-17T13:45:00.000Z" },
      entries: currentEntries,
      evaluatedAt: "2026-08-17T14:00:00.000Z",
    });

    const heavyWarranted = outcome.symbolChanges.filter((c) => isHeavyWorkWarranted(c.changeClass));
    expect(heavyWarranted).toHaveLength(5);

    // RAW_SIGNAL_COUNT_TEST / POST_MATERIALITY_COUNT for the final report.
    console.log(
      `[noise-stress] RAW_SIGNAL_COUNT=${currentEntries.length} POST_MATERIALITY_COUNT=${heavyWarranted.length}`,
    );
  });
});

describe("Noise stress test — Radar Fusion collapses many real signals into few canonical opportunities (section 33)", () => {
  it("20 raw, qualifying, cross-type situations concentrated on 5 symbols collapse to 5 canonical opportunities", async () => {
    const symbols = ["AAA", "BBB", "CCC", "DDD", "EEE"];
    const situationTypes = ["ASSET_MOVE", "COMPANY_EVENT", "COMPANY_EVENT", "COMPANY_EVENT"] as const;
    const records: RadarSituationRecord[] = [];
    let idx = 0;
    for (const symbol of symbols) {
      for (const situationType of situationTypes) {
        records.push(
          record({
            radarSituationId: `radar:stress:${symbol}:${idx}`,
            primarySymbol: symbol,
            situationType,
            direction: "POSITIVE",
            decisionGuidance: buildDecisionGuidanceAssessment({
              setupQualityScore: 40,
              actionConfidenceScore: 30 + idx, // deterministic priority ordering
            }),
          }),
        );
        idx += 1;
      }
    }
    expect(records).toHaveLength(20); // RAW_SIGNAL_COUNT for this pass (already-materiality-qualifying, real evidentiary records)

    const radarRepository = createInMemoryRadarRepository();
    for (const rec of records) {
      await radarRepository.saveSituation(USER_A, rec);
    }

    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");

    const finalSymbols = new Set(
      [...(result.featured ? [result.featured] : []), ...result.items].map((item) => item.situation.primarySymbol),
    );
    const finalCanonicalCount =
      result.items.length + (result.featured && !result.items.some((i) => i.situation.primarySymbol === result.featured!.situation.primarySymbol) ? 1 : 0);

    expect(finalSymbols.size).toBe(5); // one canonical card per symbol, never per signal
    expect(finalCanonicalCount).toBe(5);

    const totalFusedSignalCount =
      [...(result.featured ? [result.featured] : []), ...result.items].reduce((sum, item) => sum + item.fusedSignalCount, 0);
    expect(totalFusedSignalCount).toBe(20); // every one of the 20 real signals is still accounted for, never dropped

    console.log(
      `[noise-stress] RAW_SIGNAL_COUNT=${records.length} POST_FUSION_COUNT=${finalCanonicalCount} FINAL_OPPORTUNITY_COUNT=${finalCanonicalCount} (reduction: ${records.length} -> ${finalCanonicalCount})`,
    );
  });
});
