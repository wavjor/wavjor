import { describe, expect, it } from "vitest";
import { buildDeployableCapitalContext, hasDeployableCapitalFrom } from "@/features/deployable-capital/builder";
import { buildRawDeployableCapitalInput } from "@/features/deployable-capital/test-fixtures";

const NOW = "2026-08-14T12:00:00.000Z";

describe("buildDeployableCapitalContext", () => {
  it("no capital data at all -> UNKNOWN, deployableCapital null, never zero", () => {
    const context = buildDeployableCapitalContext(buildRawDeployableCapitalInput(), NOW);
    expect(context.status).toBe("UNKNOWN");
    expect(context.deployableCapital).toBeNull();
    expect(context.source).toBe("UNKNOWN");
  });

  it("explicit amount -> KNOWN, USER_ENTERED, HIGH confidence when fresh", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 5000, updatedAt: NOW }),
      NOW,
    );
    expect(context.status).toBe("KNOWN");
    expect(context.deployableCapital).toBe(5000);
    expect(context.source).toBe("USER_ENTERED");
    expect(context.sourceConfidence).toBe("HIGH");
  });

  it("explicit amount of exactly 0 is preserved as a real known zero, not UNKNOWN", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 0, updatedAt: NOW }),
      NOW,
    );
    expect(context.status).toBe("KNOWN");
    expect(context.deployableCapital).toBe(0);
  });

  it("Fixture I — $10k total, $4k reserved -> $6k is the only current deployable figure", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ totalCash: 10000, reservedCash: 4000, updatedAt: NOW }),
      NOW,
    );
    expect(context.status).toBe("KNOWN");
    expect(context.deployableCapital).toBe(6000);
    expect(context.totalCash).toBe(10000);
    expect(context.reservedCash).toBe(4000);
  });

  it("only reservedCash given (no total, no explicit amount) -> PARTIAL, never guessed", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ reservedCash: 2000 }),
      NOW,
    );
    expect(context.status).toBe("PARTIAL");
    expect(context.deployableCapital).toBeNull();
    expect(context.source).toBe("DERIVED_PARTIAL");
  });

  it("only totalCash given (no reserved, no explicit amount) -> PARTIAL, never guessed", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ totalCash: 8000 }),
      NOW,
    );
    expect(context.status).toBe("PARTIAL");
    expect(context.deployableCapital).toBeNull();
  });

  it("reserved cash exceeding total never produces a negative deployable figure", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ totalCash: 3000, reservedCash: 5000, updatedAt: NOW }),
      NOW,
    );
    expect(context.deployableCapital).toBe(0);
  });

  it("Fixture J — monthly contribution is never an input to this function at all (not current cash)", () => {
    // No `monthlyContribution` field exists on RawDeployableCapitalInput —
    // structurally impossible to feed in. Confirms UNKNOWN stays UNKNOWN.
    const context = buildDeployableCapitalContext(buildRawDeployableCapitalInput(), NOW);
    expect(context.status).toBe("UNKNOWN");
  });

  it("a figure updated 30 days ago is FRESH", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 1000, updatedAt: "2026-07-15T12:00:00.000Z" }),
      NOW,
    );
    expect(context.freshness).toBe("FRESH");
    expect(context.status).toBe("KNOWN");
  });

  it("a figure updated 90 days ago is AGING but still KNOWN (MEDIUM confidence, not blocked)", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 1000, updatedAt: "2026-05-16T12:00:00.000Z" }),
      NOW,
    );
    expect(context.freshness).toBe("AGING");
    expect(context.status).toBe("KNOWN");
    expect(context.sourceConfidence).toBe("MEDIUM");
  });

  it("a figure updated 200 days ago is STALE — status degrades but the amount is never zeroed", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 4200, updatedAt: "2026-01-26T12:00:00.000Z" }),
      NOW,
    );
    expect(context.freshness).toBe("STALE");
    expect(context.status).toBe("STALE");
    expect(context.deployableCapital).toBe(4200);
    expect(context.sourceConfidence).toBe("LOW");
  });

  it("currency defaults to USD when not specified", () => {
    const context = buildDeployableCapitalContext(buildRawDeployableCapitalInput({ amount: 100 }), NOW);
    expect(context.currency).toBe("USD");
  });

  it("reasonCodes never contain a dollar amount (privacy — Phase 38)", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 123456, updatedAt: NOW }),
      NOW,
    );
    for (const code of context.reasonCodes) {
      expect(code).not.toMatch(/\d/);
    }
  });
});

describe("hasDeployableCapitalFrom", () => {
  it("UNKNOWN -> null (never treated as having capital, never treated as zero)", () => {
    const context = buildDeployableCapitalContext(buildRawDeployableCapitalInput(), NOW);
    expect(hasDeployableCapitalFrom(context)).toBeNull();
  });

  it("PARTIAL -> null", () => {
    const context = buildDeployableCapitalContext(buildRawDeployableCapitalInput({ totalCash: 100 }), NOW);
    expect(hasDeployableCapitalFrom(context)).toBeNull();
  });

  it("KNOWN with a positive figure -> true", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 500, updatedAt: NOW }),
      NOW,
    );
    expect(hasDeployableCapitalFrom(context)).toBe(true);
  });

  it("KNOWN with exactly 0 -> false (a real, explicit zero — distinct from null/unknown)", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 0, updatedAt: NOW }),
      NOW,
    );
    expect(hasDeployableCapitalFrom(context)).toBe(false);
  });

  it("STALE still resolves a real true/false off the last-known figure, never null", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 3000, updatedAt: "2026-01-01T00:00:00.000Z" }),
      NOW,
    );
    expect(context.status).toBe("STALE");
    expect(hasDeployableCapitalFrom(context)).toBe(true);
  });
});
