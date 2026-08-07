import { describe, expect, it } from "vitest";
import { detectContradictions } from "@/features/research-engine/contradiction";
import { buildEvidenceItem } from "@/features/research-engine/test-fixtures";

const NVDA = [{ type: "holding" as const, symbol: "NVDA", label: "NVDA" }];
const AAPL = [{ type: "holding" as const, symbol: "AAPL", label: "AAPL" }];

describe("detectContradictions", () => {
  it("returns [] for [] and for a single item", () => {
    expect(detectContradictions([])).toEqual([]);
    expect(detectContradictions([buildEvidenceItem()])).toEqual([]);
  });

  it("detects a DIRECT contradiction — same tier, opposite-sign percent claims about the same entity", () => {
    const a = buildEvidenceItem({
      evidenceId: "a",
      entityRefs: NVDA,
      sourceTier: "primary",
      statement: "NVDA is trading at 142.18 USD, up 5.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      entityRefs: NVDA,
      sourceTier: "primary",
      statement: "NVDA shares fell sharply, down 6.00% amid concerns.",
    });
    const [contradiction] = detectContradictions([a, b]);
    expect(contradiction.kind).toBe("direct");
    expect(contradiction.evidenceIds.slice().sort()).toEqual(["a", "b"]);
  });

  it("detects a PRIMARY-VS-SECONDARY conflict — opposite-sign claims from differing source tiers", () => {
    const a = buildEvidenceItem({
      evidenceId: "primary-item",
      entityRefs: NVDA,
      sourceTier: "primary",
      statement: "NVDA is trading at 142.18 USD, up 5.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "secondary-item",
      entityRefs: NVDA,
      sourceTier: "secondary",
      statement: "NVDA shares fell sharply, down 6.00% amid concerns.",
    });
    const [contradiction] = detectContradictions([a, b]);
    expect(contradiction.kind).toBe("primary-vs-secondary");
  });

  it("detects a SCOPE-MISMATCH — same-sign claims with a very large magnitude gap", () => {
    const a = buildEvidenceItem({
      evidenceId: "small-move",
      entityRefs: NVDA,
      statement: "NVDA is trading at 142.18 USD, up 2.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "big-move",
      entityRefs: NVDA,
      statement: "NVDA surged, up 35.00% this quarter.",
    });
    const [contradiction] = detectContradictions([a, b]);
    expect(contradiction.kind).toBe("scope-mismatch");
  });

  it("detects a TIMING-MISMATCH — the same claim reported far apart in time", () => {
    const now = Date.now();
    const a = buildEvidenceItem({
      evidenceId: "earlier",
      entityRefs: NVDA,
      statement: "NVDA is trading at 142.00 USD, up 5.00% today.",
      publishedAt: new Date(now - 48 * 3_600_000).toISOString(),
    });
    const b = buildEvidenceItem({
      evidenceId: "later",
      entityRefs: NVDA,
      statement: "NVDA is trading at 142.30 USD, up 5.20% today.",
      publishedAt: new Date(now).toISOString(),
    });
    const [contradiction] = detectContradictions([a, b]);
    expect(contradiction.kind).toBe("timing-mismatch");
  });

  it("detects FACT-VS-INTERPRETATION — a real market-data fact next to a speculative claim about the same entity", () => {
    const fact = buildEvidenceItem({
      evidenceId: "fact",
      entityRefs: NVDA,
      sourceClass: "market-data",
      statement: "NVDA is trading at 142.18 USD, up 2.34% today.",
    });
    const opinion = buildEvidenceItem({
      evidenceId: "opinion",
      entityRefs: NVDA,
      sourceClass: "high-quality-news",
      statement: "Analysts believe NVDA could see further gains ahead.",
    });
    const [contradiction] = detectContradictions([fact, opinion]);
    expect(contradiction.kind).toBe("fact-vs-interpretation");
  });

  it("detects UNRESOLVED disagreement — qualitative sentiment conflict with no numeric claim on either side", () => {
    const a = buildEvidenceItem({
      evidenceId: "positive-take",
      entityRefs: NVDA,
      statement: "NVDA delivered a strong quarter, up sharply after earnings.",
    });
    const b = buildEvidenceItem({
      evidenceId: "negative-take",
      entityRefs: NVDA,
      statement: "NVDA delivered a weak quarter, down sharply after earnings.",
    });
    const [contradiction] = detectContradictions([a, b]);
    expect(contradiction.kind).toBe("unresolved");
  });

  it("does not flag non-conflicting evidence — claims that roughly agree and were reported close in time", () => {
    const now = Date.now();
    const a = buildEvidenceItem({
      evidenceId: "a",
      entityRefs: NVDA,
      statement: "NVDA is trading at 142.00 USD, up 5.00% today.",
      publishedAt: new Date(now).toISOString(),
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      entityRefs: NVDA,
      statement: "NVDA is trading at 142.30 USD, up 5.20% today.",
      publishedAt: new Date(now - 3_600_000).toISOString(),
    });
    expect(detectContradictions([a, b])).toEqual([]);
  });

  it("never flags evidence about different entities, even with directly opposing claims", () => {
    const a = buildEvidenceItem({
      evidenceId: "a",
      entityRefs: NVDA,
      statement: "NVDA up 5.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      entityRefs: AAPL,
      statement: "AAPL down 5.00% today.",
    });
    expect(detectContradictions([a, b])).toEqual([]);
  });

  it("duplicate-family protection: two members of the same EvidenceFamily never contradict each other", () => {
    const a = buildEvidenceItem({
      evidenceId: "a",
      entityRefs: NVDA,
      statement: "NVDA up 5.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      entityRefs: NVDA,
      statement: "NVDA down 6.00% today.",
    });
    const families = [
      {
        familyId: "family:a",
        canonicalEvidenceId: "a",
        memberEvidenceIds: ["a", "b"],
        reason: "identical-fingerprint" as const,
        canonicalSelectionReason: "test",
        contributesIndependentSource: true,
      },
    ];
    expect(detectContradictions([a, b], { families })).toEqual([]);
  });

  it("never runs a contradiction check against non-evidentiary (MOCK/FALLBACK) evidence", () => {
    const real = buildEvidenceItem({
      evidenceId: "real",
      entityRefs: NVDA,
      statement: "NVDA up 5.00% today.",
      provenanceStatus: "LIVE",
    });
    const mock = buildEvidenceItem({
      evidenceId: "mock",
      entityRefs: NVDA,
      statement: "NVDA down 6.00% today.",
      provenanceStatus: "MOCK",
    });
    expect(detectContradictions([real, mock])).toEqual([]);
  });

  it("preserves both sides — evidenceIds references both real items, description states both statements, and neither is declared correct", () => {
    const a = buildEvidenceItem({
      evidenceId: "a",
      entityRefs: NVDA,
      statement: "NVDA up 5.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      entityRefs: NVDA,
      statement: "NVDA down 6.00% today.",
    });
    const [contradiction] = detectContradictions([a, b]);
    expect(contradiction.evidenceIds).toContain("a");
    expect(contradiction.evidenceIds).toContain("b");
    expect(contradiction.description).toContain("NVDA up 5.00% today.");
    expect(contradiction.description).toContain("NVDA down 6.00% today.");
    expect(contradiction.description.toLowerCase()).not.toMatch(
      /is correct|is right|is true|the winner/,
    );
  });

  it("produces deterministic, stable contradictionIds regardless of input pair order", () => {
    const a = buildEvidenceItem({
      evidenceId: "a",
      entityRefs: NVDA,
      statement: "NVDA up 5.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      entityRefs: NVDA,
      statement: "NVDA down 6.00% today.",
    });
    const [first] = detectContradictions([a, b]);
    const [second] = detectContradictions([b, a]);
    expect(first.contradictionId).toBe(second.contradictionId);
  });

  it("is fully deterministic — the same input always produces the same output", () => {
    const a = buildEvidenceItem({
      evidenceId: "a",
      entityRefs: NVDA,
      statement: "NVDA up 5.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      entityRefs: NVDA,
      statement: "NVDA down 6.00% today.",
    });
    expect(detectContradictions([a, b])).toEqual(detectContradictions([a, b]));
  });

  it("references only real, already-collected EvidenceItem ids — never a fabricated id", () => {
    const a = buildEvidenceItem({
      evidenceId: "a",
      entityRefs: NVDA,
      statement: "NVDA up 5.00% today.",
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      entityRefs: NVDA,
      statement: "NVDA down 6.00% today.",
    });
    const realIds = new Set([a.evidenceId, b.evidenceId]);
    for (const contradiction of detectContradictions([a, b])) {
      for (const id of contradiction.evidenceIds) {
        expect(realIds.has(id)).toBe(true);
      }
    }
  });
});
