import { describe, expect, it } from "vitest";
import {
  brainId,
  buildCompoundFinding,
  buildConflictFinding,
  categoryLabelForSymbol,
  entityOf,
  sameOrOverlappingEntity,
} from "@/features/intelligence-engine/brain/shared";
import { buildSignal } from "@/features/intelligence-engine/brain/test-fixtures";

describe("entityOf", () => {
  it("reads primaryEntity off an IntelligenceStory-shaped finding", () => {
    const entity = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    expect(entityOf({ primaryEntity: entity } as never)).toBe(entity);
  });

  it("reads entity off a BrainFinding-shaped finding", () => {
    const entity = { type: "portfolio" as const, symbol: null, label: "Portfolio" };
    expect(entityOf({ entity } as never)).toBe(entity);
  });
});

describe("brainId", () => {
  it("is deterministic and lowercases every part", () => {
    expect(brainId("compound", "Same-Category", "Sig:1")).toBe("compound:same-category:sig:1");
  });
});

describe("categoryLabelForSymbol", () => {
  it("resolves a real symbol to its real category label", () => {
    expect(categoryLabelForSymbol("NVDA")).toBe("US Stocks");
  });

  it("returns null for a symbol with no catalog entry", () => {
    expect(categoryLabelForSymbol("NOT-A-REAL-SYMBOL")).toBeNull();
  });
});

describe("sameOrOverlappingEntity", () => {
  it("matches the exact same symbol", () => {
    const a = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    const b = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    expect(sameOrOverlappingEntity(a, b)).toBe(true);
  });

  it("matches two symbols in the same real category", () => {
    // NVDA and AAPL are both "us-stock" in mockAssets.
    const a = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    const b = { type: "holding" as const, symbol: "AAPL", label: "AAPL" };
    expect(sameOrOverlappingEntity(a, b)).toBe(true);
  });

  it("matches a category entity to a holding entity in that category", () => {
    const category = { type: "category" as const, symbol: null, label: "US Stocks" };
    const holding = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    expect(sameOrOverlappingEntity(category, holding)).toBe(true);
    expect(sameOrOverlappingEntity(holding, category)).toBe(true);
  });

  it("does not match unrelated symbols/categories", () => {
    const a = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    const b = { type: "category" as const, symbol: null, label: "Crypto" };
    expect(sameOrOverlappingEntity(a, b)).toBe(false);
  });

  it("falls back to type+label equality when neither side has a symbol", () => {
    const a = { type: "portfolio" as const, symbol: null, label: "Portfolio" };
    const b = { type: "portfolio" as const, symbol: null, label: "Portfolio" };
    expect(sameOrOverlappingEntity(a, b)).toBe(true);
  });
});

describe("buildCompoundFinding", () => {
  it("takes confidence as the min and priority/strength as the max of its constituents", () => {
    const a = buildSignal({
      evaluator: "concentration",
      confidence: 90,
      personalImpact: 40,
      strength: "MODERATE",
    });
    const b = buildSignal({
      evaluator: "single-position-risk",
      confidence: 60,
      personalImpact: 95,
      strength: "VERY_STRONG",
    });
    const finding = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [a, b],
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    expect(finding.confidence).toBe(Math.min(a.confidence, b.confidence));
    expect(finding.priority).toBe(Math.max(a.priority, b.priority));
    expect(finding.signalIds).toEqual([a.id, b.id]);
    expect(finding.evidence).toEqual([...a.evidence, ...b.evidence]);
    expect(finding.storyIds).toEqual([]);
    expect(finding.kind).toBe("compound");
  });
});

describe("buildConflictFinding", () => {
  it("takes confidence and severity as the min of both sides", () => {
    const a = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      confidence: 95,
      personalImpact: 95,
    });
    const b = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      confidence: 55,
      personalImpact: 30,
    });
    const finding = buildConflictFinding({
      conflictKind: "performance-vs-risk",
      a,
      b,
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    expect(finding.confidence).toBe(Math.min(a.confidence, b.confidence));
    expect(finding.severity).toBe(Math.min(a.priority, b.priority));
    expect(finding.priority).toBe(finding.severity);
    expect(finding.signalIds).toEqual([a.id, b.id]);
    expect(finding.kind).toBe("conflict");
  });
});
