import { describe, expect, it } from "vitest";
import { assessSourceQuality } from "@/features/research-engine/quality";
import { buildEvidenceItem } from "@/features/research-engine/test-fixtures";

const NOW = new Date("2026-06-15T12:00:00Z").getTime();

describe("assessSourceQuality", () => {
  it("returns [] for [] without throwing", () => {
    expect(assessSourceQuality([])).toEqual([]);
  });

  it("returns one assessment per evidence item, keyed by evidenceId", () => {
    const items = [buildEvidenceItem({ evidenceId: "a" }), buildEvidenceItem({ evidenceId: "b" })];
    const assessments = assessSourceQuality(items);
    expect(assessments.map((a) => a.evidenceId)).toEqual(["a", "b"]);
  });

  it("historicalReliability is always null — no persisted track record exists yet", () => {
    const [assessment] = assessSourceQuality([buildEvidenceItem()]);
    expect(assessment.dimensions.historicalReliability).toBeNull();
  });

  it("scores a primary source's authority higher than a secondary one", () => {
    const primary = buildEvidenceItem({ sourceTier: "primary", sourceAuthorityTier: 1 });
    const secondary = buildEvidenceItem({ sourceTier: "secondary", sourceAuthorityTier: 3 });
    const [primaryAssessment, secondaryAssessment] = assessSourceQuality([primary, secondary]);
    expect(primaryAssessment.dimensions.primaryAuthority).toBeGreaterThan(
      secondaryAssessment.dimensions.primaryAuthority,
    );
  });

  it("scores direct evidence higher on directness than indirect evidence", () => {
    const direct = buildEvidenceItem({ directness: "direct" });
    const indirect = buildEvidenceItem({ directness: "indirect" });
    const [directAssessment, indirectAssessment] = assessSourceQuality([direct, indirect]);
    expect(directAssessment.dimensions.directness).toBeGreaterThan(
      indirectAssessment.dimensions.directness,
    );
  });

  it("scores real market-data reputation higher than a weak social signal class", () => {
    const marketData = buildEvidenceItem({ sourceClass: "market-data" });
    const weakSignal = buildEvidenceItem({ sourceClass: "social-weak-signal" });
    const [marketAssessment, weakAssessment] = assessSourceQuality([marketData, weakSignal]);
    expect(marketAssessment.dimensions.reputation).toBeGreaterThan(
      weakAssessment.dimensions.reputation,
    );
  });

  it("scores fresher evidence higher on recency than stale evidence", () => {
    const fresh = buildEvidenceItem({ publishedAt: new Date(NOW - 3_600_000).toISOString() });
    const stale = buildEvidenceItem({ publishedAt: new Date(NOW - 60 * 86_400_000).toISOString() });
    const assessments = assessSourceQuality([fresh, stale], { now: NOW });
    expect(assessments[0].dimensions.recency).toBeGreaterThan(assessments[1].dimensions.recency);
  });

  it("gives a neutral (not zero, not confirmed-stale) recency score when publishedAt is null", () => {
    const [assessment] = assessSourceQuality([buildEvidenceItem({ publishedAt: null })], {
      now: NOW,
    });
    expect(assessment.dimensions.recency).toBeGreaterThan(0);
    expect(assessment.dimensions.recency).toBeLessThan(100);
  });

  it("scores a longer, more detailed statement higher on specificity than a bare fragment", () => {
    const detailed = buildEvidenceItem({
      statement:
        "NVIDIA reported quarterly revenue of 35 billion dollars, up 94 percent year over year, driven by strong data center demand.",
    });
    const bare = buildEvidenceItem({ statement: "NVDA up." });
    const [detailedAssessment, bareAssessment] = assessSourceQuality([detailed, bare]);
    expect(detailedAssessment.dimensions.specificity).toBeGreaterThan(
      bareAssessment.dimensions.specificity,
    );
  });

  it("scores transparency higher for a real (evidentiary) item with a real URL than one without", () => {
    const withUrl = buildEvidenceItem({
      sourceUrl: "https://reuters.com/a",
      provenanceStatus: "LIVE",
    });
    const withoutUrl = buildEvidenceItem({ sourceUrl: null });
    const [withUrlAssessment, withoutUrlAssessment] = assessSourceQuality([withUrl, withoutUrl]);
    expect(withUrlAssessment.dimensions.transparency).toBeGreaterThan(
      withoutUrlAssessment.dimensions.transparency,
    );
  });

  it("marks a family's canonical member more independent than a non-canonical duplicate", () => {
    const canonical = buildEvidenceItem({ evidenceId: "canonical" });
    const duplicate = buildEvidenceItem({ evidenceId: "duplicate" });
    const families = [
      {
        familyId: "family:canonical",
        canonicalEvidenceId: "canonical",
        memberEvidenceIds: ["canonical", "duplicate"],
        reason: "identical-fingerprint" as const,
        canonicalSelectionReason: "test",
        contributesIndependentSource: true,
      },
    ];
    const assessments = assessSourceQuality([canonical, duplicate], { families });
    const canonicalAssessment = assessments.find((a) => a.evidenceId === "canonical")!;
    const duplicateAssessment = assessments.find((a) => a.evidenceId === "duplicate")!;
    expect(canonicalAssessment.dimensions.independence).toBeGreaterThan(
      duplicateAssessment.dimensions.independence,
    );
  });

  it("gives higher corroboration to an item with other evidentiary items about the same entity", () => {
    const alone = buildEvidenceItem({
      evidenceId: "alone",
      entityRefs: [{ type: "holding", symbol: "SOLO", label: "SOLO" }],
    });
    const corroborated = buildEvidenceItem({
      evidenceId: "corroborated",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const otherCorroborating = buildEvidenceItem({
      evidenceId: "other",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const assessments = assessSourceQuality([alone, corroborated, otherCorroborating]);
    const aloneAssessment = assessments.find((a) => a.evidenceId === "alone")!;
    const corroboratedAssessment = assessments.find((a) => a.evidenceId === "corroborated")!;
    expect(corroboratedAssessment.dimensions.corroboration).toBeGreaterThan(
      aloneAssessment.dimensions.corroboration,
    );
  });

  it("never lets a non-evidentiary MOCK item's corroboration count boost a real item's score", () => {
    const real = buildEvidenceItem({
      evidenceId: "real",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
      provenanceStatus: "LIVE",
    });
    const mock = buildEvidenceItem({
      evidenceId: "mock",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
      provenanceStatus: "MOCK",
    });
    const withOnlyMock = assessSourceQuality([real, mock]);
    const realAlone = assessSourceQuality([real]);
    const realWithMock = withOnlyMock.find((a) => a.evidenceId === "real")!;
    const realOnly = realAlone.find((a) => a.evidenceId === "real")!;
    expect(realWithMock.dimensions.corroboration).toBe(realOnly.dimensions.corroboration);
  });

  it("compositeTier is a fixed, deterministic function of compositeScore", () => {
    const [assessment] = assessSourceQuality([buildEvidenceItem()]);
    if (assessment.compositeScore >= 75) expect(assessment.compositeTier).toBe(1);
    else if (assessment.compositeScore >= 50) expect(assessment.compositeTier).toBe(2);
    else expect(assessment.compositeTier).toBe(3);
  });

  it("every dimension stays within 0-100 (or null for historicalReliability)", () => {
    const items = [
      buildEvidenceItem({ statement: "x".repeat(2000) }),
      buildEvidenceItem({ publishedAt: null, sourceUrl: null, entityRefs: [] }),
    ];
    for (const assessment of assessSourceQuality(items)) {
      for (const [key, value] of Object.entries(assessment.dimensions)) {
        if (key === "historicalReliability") {
          expect(value).toBeNull();
        } else {
          expect(value as number).toBeGreaterThanOrEqual(0);
          expect(value as number).toBeLessThanOrEqual(100);
        }
      }
      expect(assessment.compositeScore).toBeGreaterThanOrEqual(0);
      expect(assessment.compositeScore).toBeLessThanOrEqual(100);
    }
  });

  it("is deterministic — the same input always produces the same assessment", () => {
    const items = [buildEvidenceItem({ evidenceId: "a" }), buildEvidenceItem({ evidenceId: "b" })];
    const first = assessSourceQuality(items, { now: NOW });
    const second = assessSourceQuality(items, { now: NOW });
    expect(first).toEqual(second);
  });
});
