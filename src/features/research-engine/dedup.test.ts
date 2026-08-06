import { describe, expect, it } from "vitest";
import { buildEvidenceFamilies } from "@/features/research-engine/dedup";
import { buildEvidenceItem } from "@/features/research-engine/test-fixtures";

describe("buildEvidenceFamilies", () => {
  it("returns [] for no evidence", () => {
    expect(buildEvidenceFamilies([])).toEqual([]);
  });

  it("gives a single item its own single-item family", () => {
    const item = buildEvidenceItem();
    const [family] = buildEvidenceFamilies([item]);
    expect(family.memberEvidenceIds).toEqual([item.evidenceId]);
    expect(family.canonicalEvidenceId).toBe(item.evidenceId);
    expect(family.reason).toBe("single-item-family");
  });

  it("groups two items with identical statements (identical fingerprint) into one family", () => {
    const a = buildEvidenceItem({ statement: "NVDA jumped 5% on strong earnings." });
    const b = buildEvidenceItem({ statement: "NVDA jumped 5% on strong earnings." });
    const families = buildEvidenceFamilies([a, b]);
    expect(families).toHaveLength(1);
    expect(families[0].reason).toBe("identical-fingerprint");
    expect(families[0].memberEvidenceIds.sort()).toEqual([a.evidenceId, b.evidenceId].sort());
  });

  it("groups near-duplicate (but not identical) statements into one family", () => {
    const a = buildEvidenceItem({
      statement:
        "NVIDIA shares jumped five percent after a strong earnings beat this quarter today",
    });
    const b = buildEvidenceItem({
      statement:
        "NVIDIA shares jumped five percent after a strong earnings beat this quarter yesterday",
    });
    const families = buildEvidenceFamilies([a, b]);
    expect(families).toHaveLength(1);
    expect(families[0].reason).toBe("near-duplicate-text");
  });

  it("keeps genuinely independent articles in separate families", () => {
    const a = buildEvidenceItem({ statement: "NVDA jumped on strong earnings." });
    const b = buildEvidenceItem({
      statement: "The Federal Reserve held interest rates steady today.",
    });
    const families = buildEvidenceFamilies([a, b]);
    expect(families).toHaveLength(2);
  });

  it("ten copies of one wire story become one family, not ten", () => {
    const items = Array.from({ length: 10 }, () =>
      buildEvidenceItem({ statement: "Reuters: NVDA announces new AI chip architecture." }),
    );
    const families = buildEvidenceFamilies(items);
    expect(families).toHaveLength(1);
    expect(families[0].memberEvidenceIds).toHaveLength(10);
  });

  it("prefers an evidentiary item as canonical over a non-evidentiary duplicate", () => {
    const mock = buildEvidenceItem({
      evidenceId: "mock-1",
      statement: "NVDA jumped on strong earnings.",
      provenanceStatus: "MOCK",
    });
    const real = buildEvidenceItem({
      evidenceId: "real-1",
      statement: "NVDA jumped on strong earnings.",
      provenanceStatus: "LIVE",
    });
    const [family] = buildEvidenceFamilies([mock, real]);
    expect(family.canonicalEvidenceId).toBe("real-1");
    expect(family.canonicalSelectionReason).toMatch(/evidentiary/i);
    expect(family.contributesIndependentSource).toBe(true);
  });

  it("a family whose only members are non-evidentiary contributes 0 independent sources", () => {
    const item = buildEvidenceItem({ provenanceStatus: "MOCK" });
    const [family] = buildEvidenceFamilies([item]);
    expect(family.contributesIndependentSource).toBe(false);
  });

  it("prefers a primary source over a secondary one when both are evidentiary and duplicates", () => {
    const secondary = buildEvidenceItem({
      evidenceId: "sec-1",
      statement: "NVDA jumped on strong earnings.",
      sourceTier: "secondary",
    });
    const primary = buildEvidenceItem({
      evidenceId: "pri-1",
      statement: "NVDA jumped on strong earnings.",
      sourceTier: "primary",
    });
    const [family] = buildEvidenceFamilies([secondary, primary]);
    expect(family.canonicalEvidenceId).toBe("pri-1");
  });

  it("prefers stronger source authority when evidentiary/tier tie", () => {
    const weak = buildEvidenceItem({
      evidenceId: "weak-1",
      statement: "NVDA jumped on strong earnings.",
      sourceAuthorityTier: 3,
    });
    const strong = buildEvidenceItem({
      evidenceId: "strong-1",
      statement: "NVDA jumped on strong earnings.",
      sourceAuthorityTier: 1,
    });
    const [family] = buildEvidenceFamilies([weak, strong]);
    expect(family.canonicalEvidenceId).toBe("strong-1");
  });

  it("prefers earlier publication time as the original report, when every other criterion ties", () => {
    const later = buildEvidenceItem({
      evidenceId: "later-1",
      statement: "NVDA jumped on strong earnings.",
      publishedAt: new Date("2026-01-02T00:00:00Z").toISOString(),
    });
    const earlier = buildEvidenceItem({
      evidenceId: "earlier-1",
      statement: "NVDA jumped on strong earnings.",
      publishedAt: new Date("2026-01-01T00:00:00Z").toISOString(),
    });
    const [family] = buildEvidenceFamilies([later, earlier]);
    expect(family.canonicalEvidenceId).toBe("earlier-1");
  });

  it("falls back to a stable id tie-break when every other criterion is equal", () => {
    const b = buildEvidenceItem({
      evidenceId: "b-item",
      statement: "NVDA jumped on strong earnings.",
    });
    const a = buildEvidenceItem({
      evidenceId: "a-item",
      statement: "NVDA jumped on strong earnings.",
    });
    const [family] = buildEvidenceFamilies([b, a]);
    expect(family.canonicalEvidenceId).toBe("a-item");
    expect(family.canonicalSelectionReason).toMatch(/tie-break/i);
  });

  it("is deterministic — the same input always produces the same families", () => {
    const items = [
      buildEvidenceItem({ evidenceId: "1", statement: "Alpha statement." }),
      buildEvidenceItem({ evidenceId: "2", statement: "Beta statement." }),
      buildEvidenceItem({ evidenceId: "3", statement: "Alpha statement." }),
    ];
    const first = buildEvidenceFamilies(items);
    const second = buildEvidenceFamilies(items);
    expect(first).toEqual(second);
  });
});
