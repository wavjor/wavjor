import { describe, expect, it } from "vitest";
import { isEnrichmentStillFresh } from "@/features/market-scanner/enrichment-freshness";
import {
  buildCheapPulseSnapshot,
  buildGlobalCandidateState,
  SCANNER_FIXTURE_EVALUATED_AT,
} from "@/features/market-scanner/test-fixtures";

const NOW = SCANNER_FIXTURE_EVALUATED_AT;
function minutesLater(minutes: number): string {
  return new Date(Date.parse(NOW) + minutes * 60_000).toISOString();
}

describe("market-scanner/enrichment-freshness — isEnrichmentStillFresh", () => {
  it("1. no previous record — never fresh, always (re)try", () => {
    const pulse = buildCheapPulseSnapshot();
    expect(isEnrichmentStillFresh(pulse, null, NOW)).toBe(false);
  });

  it("2. previous record with no enrichment attached — never fresh", () => {
    const pulse = buildCheapPulseSnapshot();
    const previous = buildGlobalCandidateState({ enrichment: null, enrichmentComputedAt: null });
    expect(isEnrichmentStillFresh(pulse, previous, NOW)).toBe(false);
  });

  it("3. inside the 60-minute window with no acceleration — fresh, skip re-fetch", () => {
    const previous = buildGlobalCandidateState({ enrichmentComputedAt: NOW });
    const pulse = buildCheapPulseSnapshot({
      changePercent: previous.cheapPulse.changePercent,
    });
    expect(isEnrichmentStillFresh(pulse, previous, minutesLater(30))).toBe(true);
  });

  it("4. exactly at the 60-minute boundary — no longer fresh (>= gate)", () => {
    const previous = buildGlobalCandidateState({ enrichmentComputedAt: NOW });
    const pulse = buildCheapPulseSnapshot({ changePercent: previous.cheapPulse.changePercent });
    expect(isEnrichmentStillFresh(pulse, previous, minutesLater(60))).toBe(false);
  });

  it("5. beyond 60 minutes — not fresh, re-fetch warranted", () => {
    const previous = buildGlobalCandidateState({ enrichmentComputedAt: NOW });
    const pulse = buildCheapPulseSnapshot({ changePercent: previous.cheapPulse.changePercent });
    expect(isEnrichmentStillFresh(pulse, previous, minutesLater(90))).toBe(false);
  });

  it("6. meaningful reacceleration inside the window still forces a re-fetch", () => {
    const previous = buildGlobalCandidateState({
      enrichmentComputedAt: NOW,
      cheapPulse: buildCheapPulseSnapshot({ changePercent: 4 }),
    });
    const pulse = buildCheapPulseSnapshot({ changePercent: 9 }); // +5pp acceleration
    expect(isEnrichmentStillFresh(pulse, previous, minutesLater(10))).toBe(false);
  });

  it("7. previous enrichment reported insufficient history (momentumPercent null) — always retry", () => {
    const previous = buildGlobalCandidateState({
      enrichmentComputedAt: NOW,
      enrichment: { momentumPercent: null, momentumWindowTradingDays: 20, reasonCodes: [] },
    });
    const pulse = buildCheapPulseSnapshot({ changePercent: previous.cheapPulse.changePercent });
    expect(isEnrichmentStillFresh(pulse, previous, minutesLater(5))).toBe(false);
  });

  it("8. unparseable previous timestamp — fails closed toward re-fetching, never trusts an unverifiable freshness claim", () => {
    const previous = buildGlobalCandidateState({ enrichmentComputedAt: "not-a-real-timestamp" });
    const pulse = buildCheapPulseSnapshot({ changePercent: previous.cheapPulse.changePercent });
    expect(isEnrichmentStillFresh(pulse, previous, NOW)).toBe(false);
  });
});
