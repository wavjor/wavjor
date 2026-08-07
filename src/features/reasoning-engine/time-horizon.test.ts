import { describe, expect, it } from "vitest";
import {
  assessTimeHorizon,
  computeFreshness,
  evidenceAgeDays,
  horizonForCategory,
} from "@/features/reasoning-engine/time-horizon";
import { buildEvidenceItem, FIXED_TIMESTAMP } from "@/features/reasoning-engine/test-fixtures";

const DAY = 24 * 60 * 60 * 1000;
function daysAfter(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * DAY).toISOString();
}

describe("evidenceAgeDays", () => {
  it("computes real elapsed days from publishedAt", () => {
    const evidence = buildEvidenceItem({ publishedAt: FIXED_TIMESTAMP });
    expect(evidenceAgeDays(evidence, daysAfter(FIXED_TIMESTAMP, 5))).toBeCloseTo(5, 5);
  });

  it("falls back to retrievedAt when publishedAt is null", () => {
    const evidence = buildEvidenceItem({ publishedAt: null, retrievedAt: FIXED_TIMESTAMP });
    expect(evidenceAgeDays(evidence, daysAfter(FIXED_TIMESTAMP, 2))).toBeCloseTo(2, 5);
  });

  it("never returns a negative age", () => {
    const evidence = buildEvidenceItem({ publishedAt: FIXED_TIMESTAMP });
    expect(evidenceAgeDays(evidence, daysAfter(FIXED_TIMESTAMP, -5))).toBe(0);
  });
});

describe("horizonForCategory — fixed per-category table with age overrides", () => {
  it("maps technical-liquidity-movement and unexplained-movement to IMMEDIATE regardless of age", () => {
    expect(horizonForCategory("technical-liquidity-movement", 0)).toBe("IMMEDIATE");
    expect(horizonForCategory("technical-liquidity-movement", 100)).toBe("IMMEDIATE");
    expect(horizonForCategory("unexplained-movement", 100)).toBe("IMMEDIATE");
  });

  it("maps a fresh company-specific-event to SHORT_TERM", () => {
    expect(horizonForCategory("company-specific-event", 1)).toBe("SHORT_TERM");
  });

  it("ages a company-specific-event into MEDIUM_TERM past the override threshold", () => {
    expect(horizonForCategory("company-specific-event", 7)).toBe("SHORT_TERM");
    expect(horizonForCategory("company-specific-event", 8)).toBe("MEDIUM_TERM");
  });

  it("maps sector-movement/broad-market-movement to MEDIUM_TERM", () => {
    expect(horizonForCategory("sector-movement", 1)).toBe("MEDIUM_TERM");
    expect(horizonForCategory("broad-market-movement", 1)).toBe("MEDIUM_TERM");
  });

  it("ages a macro-event into LONG_TERM past its override threshold", () => {
    expect(horizonForCategory("macro-event", 30)).toBe("MEDIUM_TERM");
    expect(horizonForCategory("macro-event", 31)).toBe("LONG_TERM");
  });

  it("maps earnings-related-event to SHORT_TERM with no age override", () => {
    expect(horizonForCategory("earnings-related-event", 200)).toBe("SHORT_TERM");
  });
});

describe("computeFreshness", () => {
  it("returns STALE for an empty evidence list", () => {
    expect(computeFreshness([], FIXED_TIMESTAMP)).toBe("STALE");
  });

  it("returns CURRENT within the current threshold", () => {
    const evidence = buildEvidenceItem({ publishedAt: FIXED_TIMESTAMP });
    expect(computeFreshness([evidence], daysAfter(FIXED_TIMESTAMP, 2))).toBe("CURRENT");
  });

  it("returns AGING between the current and stale thresholds", () => {
    const evidence = buildEvidenceItem({ publishedAt: FIXED_TIMESTAMP });
    expect(computeFreshness([evidence], daysAfter(FIXED_TIMESTAMP, 10))).toBe("AGING");
  });

  it("returns STALE beyond the aging threshold", () => {
    const evidence = buildEvidenceItem({ publishedAt: FIXED_TIMESTAMP });
    expect(computeFreshness([evidence], daysAfter(FIXED_TIMESTAMP, 30))).toBe("STALE");
  });

  it("reflects the freshest item, not the average, when evidence ages are mixed", () => {
    const fresh = buildEvidenceItem({ publishedAt: daysAfter(FIXED_TIMESTAMP, 25) });
    const stale = buildEvidenceItem({ publishedAt: FIXED_TIMESTAMP });
    expect(computeFreshness([fresh, stale], daysAfter(FIXED_TIMESTAMP, 26))).toBe("CURRENT");
  });
});

describe("assessTimeHorizon", () => {
  it("falls back to the category default with no mismatch when there is no supporting evidence", () => {
    const result = assessTimeHorizon({
      category: "macro-event",
      supportingEvidenceIds: [],
      evidenceById: new Map(),
      now: FIXED_TIMESTAMP,
    });
    expect(result).toEqual({ horizon: "MEDIUM_TERM", mismatch: false, freshness: "STALE" });
  });

  it("reports no mismatch when all supporting evidence lands in the same bucket", () => {
    const e1 = buildEvidenceItem({ evidenceId: "e1", publishedAt: FIXED_TIMESTAMP });
    const e2 = buildEvidenceItem({ evidenceId: "e2", publishedAt: FIXED_TIMESTAMP });
    const result = assessTimeHorizon({
      category: "company-specific-event",
      supportingEvidenceIds: ["e1", "e2"],
      evidenceById: new Map([
        ["e1", e1],
        ["e2", e2],
      ]),
      now: daysAfter(FIXED_TIMESTAMP, 1),
    });
    expect(result.mismatch).toBe(false);
    expect(result.horizon).toBe("SHORT_TERM");
  });

  it("detects a mixed-time-horizon mismatch when supporting evidence spans buckets", () => {
    const now = daysAfter(FIXED_TIMESTAMP, 10);
    const freshItem = buildEvidenceItem({
      evidenceId: "e-fresh",
      publishedAt: daysAfter(FIXED_TIMESTAMP, 9),
    }); // age 1 -> SHORT_TERM
    const oldItem = buildEvidenceItem({ evidenceId: "e-old", publishedAt: FIXED_TIMESTAMP }); // age 10 -> MEDIUM_TERM
    const result = assessTimeHorizon({
      category: "company-specific-event",
      supportingEvidenceIds: ["e-fresh", "e-old"],
      evidenceById: new Map([
        ["e-fresh", freshItem],
        ["e-old", oldItem],
      ]),
      now,
    });
    expect(result.mismatch).toBe(true);
    // Dominant horizon is the shortest (most immediate) bucket, never an arbitrary pick.
    expect(result.horizon).toBe("SHORT_TERM");
  });

  it("is deterministic across repeated calls with the same input", () => {
    const e1 = buildEvidenceItem({ evidenceId: "e1", publishedAt: FIXED_TIMESTAMP });
    const input = {
      category: "sector-movement" as const,
      supportingEvidenceIds: ["e1"],
      evidenceById: new Map([["e1", e1]]),
      now: daysAfter(FIXED_TIMESTAMP, 2),
    };
    expect(assessTimeHorizon(input)).toEqual(assessTimeHorizon(input));
  });
});
