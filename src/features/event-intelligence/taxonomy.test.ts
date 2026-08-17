import { describe, expect, it } from "vitest";
import { classifyHeadline } from "@/features/event-intelligence/taxonomy";

describe("classifyHeadline — taxonomy", () => {
  it("classifies guidance raises as GUIDANCE / POSITIVE with high confidence", () => {
    const result = classifyHeadline("Apple raises full-year guidance");
    expect(result.eventType).toBe("GUIDANCE");
    expect(result.direction).toBe("POSITIVE");
    expect(result.confidence).toBe("HIGH");
    expect(result.matchedRuleIds.length).toBeGreaterThan(0);
  });

  it("classifies guidance cuts as GUIDANCE / NEGATIVE", () => {
    const result = classifyHeadline("Acme lowers its 2026 outlook");
    expect(result.eventType).toBe("GUIDANCE");
    expect(result.direction).toBe("NEGATIVE");
  });

  it("classifies a reaffirmed outlook as GUIDANCE with UNKNOWN direction", () => {
    const result = classifyHeadline("Acme reaffirms full-year guidance");
    expect(result.eventType).toBe("GUIDANCE");
    expect(result.direction).toBe("UNKNOWN");
    expect(result.confidence).toBe("MODERATE");
  });

  it("classifies quarterly-results headlines as EARNINGS with a wording-supported direction", () => {
    const miss = classifyHeadline("Tesla Q3 deliveries fall short of Street estimates");
    expect(miss.eventType).toBe("EARNINGS");
    expect(miss.direction).toBe("NEGATIVE");

    const beat = classifyHeadline("Acme reports revenue that beats analyst expectations");
    expect(beat.eventType).toBe("EARNINGS");
    expect(beat.direction).toBe("POSITIVE");
  });

  it("classifies acquisitions as M_AND_A with UNKNOWN direction by default", () => {
    const result = classifyHeadline("Microsoft to acquire gaming studio for $10 billion");
    expect(result.eventType).toBe("M_AND_A");
    expect(result.direction).toBe("UNKNOWN");
  });

  it("classifies a CEO resignation as MANAGEMENT with UNKNOWN direction — never assumed negative", () => {
    const result = classifyHeadline("Acme CEO resigns after eight years");
    expect(result.eventType).toBe("MANAGEMENT");
    expect(result.direction).toBe("UNKNOWN");
  });

  it("classifies analyst rating actions with the conventional direction", () => {
    const upgrade = classifyHeadline("Morgan upgrades Acme to Buy");
    expect(upgrade.eventType).toBe("ANALYST");
    expect(upgrade.direction).toBe("POSITIVE");

    const downgrade = classifyHeadline("Bank downgrades Acme to Sell on margin worries");
    expect(downgrade.eventType).toBe("ANALYST");
    expect(downgrade.direction).toBe("NEGATIVE");
  });

  it("classifies dividend changes with direction only for explicit raise/cut wording", () => {
    expect(classifyHeadline("Acme raises quarterly dividend by 10%")).toMatchObject({
      eventType: "DIVIDEND",
      direction: "POSITIVE",
    });
    expect(classifyHeadline("Acme suspends its dividend")).toMatchObject({
      eventType: "DIVIDEND",
      direction: "NEGATIVE",
    });
    expect(classifyHeadline("Acme declares quarterly dividend")).toMatchObject({
      eventType: "DIVIDEND",
      direction: "UNKNOWN",
    });
  });

  it("classifies regulatory approval/rejection with direction, probes without", () => {
    expect(classifyHeadline("Acme wins FDA approval for new therapy")).toMatchObject({
      eventType: "REGULATION",
      direction: "POSITIVE",
    });
    expect(classifyHeadline("FDA rejects Acme's drug application")).toMatchObject({
      eventType: "REGULATION",
      direction: "NEGATIVE",
    });
    expect(classifyHeadline("Regulators open probe into Acme practices")).toMatchObject({
      eventType: "REGULATION",
      direction: "UNKNOWN",
    });
  });

  it("classifies splits and buybacks", () => {
    expect(classifyHeadline("Acme announces 4-for-1 stock split").eventType).toBe("SPLIT");
    expect(classifyHeadline("Acme announces $5B share repurchase program")).toMatchObject({
      eventType: "BUYBACK",
      direction: "POSITIVE",
    });
  });

  it("returns UNCLASSIFIED / UNKNOWN for a headline no rule confidently matches", () => {
    const result = classifyHeadline("Acme shares in focus this week");
    expect(result.eventType).toBe("UNCLASSIFIED");
    expect(result.direction).toBe("UNKNOWN");
    expect(result.matchedRuleIds).toEqual([]);
  });

  it("never classifies on a single ambiguous weak cue", () => {
    // "earnings" alone is a weak cue — one weak match must not classify.
    const result = classifyHeadline("Earnings season kicks off next week");
    expect(result.eventType).toBe("UNCLASSIFIED");
  });

  it("classifies via two distinct weak cues of the same type, at LOW confidence", () => {
    const result = classifyHeadline("Earnings and revenue in focus for Acme");
    expect(result.eventType).toBe("EARNINGS");
    expect(result.confidence).toBe("LOW");
  });

  it("is deterministic — same headline, same classification", () => {
    const headline = "Acme raises full-year guidance after record quarterly results";
    expect(classifyHeadline(headline)).toEqual(classifyHeadline(headline));
  });

  it("resolves an empty headline to UNCLASSIFIED", () => {
    expect(classifyHeadline("").eventType).toBe("UNCLASSIFIED");
  });

  describe("News Content Intelligence V1 — classifying from summary content, not headline alone", () => {
    it("a vague headline that alone is UNCLASSIFIED becomes classifiable once real summary content is available", () => {
      const headlineOnly = classifyHeadline("Acme shares in focus this week");
      expect(headlineOnly.eventType).toBe("UNCLASSIFIED");

      const withSummary = classifyHeadline(
        "Acme shares in focus this week",
        "The company raised its full-year guidance, citing stronger-than-expected demand.",
      );
      expect(withSummary.eventType).toBe("GUIDANCE");
      expect(withSummary.direction).toBe("POSITIVE");
    });

    it("a null/undefined summary is identical to omitting the parameter — exact prior headline-only behavior preserved", () => {
      const omitted = classifyHeadline("Acme raises full-year guidance");
      expect(classifyHeadline("Acme raises full-year guidance", null)).toEqual(omitted);
      expect(classifyHeadline("Acme raises full-year guidance", undefined)).toEqual(omitted);
    });

    it("an empty-string summary does not change the outcome", () => {
      const withoutSummary = classifyHeadline("Acme shares in focus this week");
      const withEmptySummary = classifyHeadline("Acme shares in focus this week", "");
      expect(withEmptySummary).toEqual(withoutSummary);
    });

    it("summary content alone (headline contributes nothing) can still qualify a classification via two distinct weak cues", () => {
      const result = classifyHeadline(
        "Acme in the news",
        "Earnings and revenue both came in for the period.",
      );
      expect(result.eventType).toBe("EARNINGS");
    });
  });
});
