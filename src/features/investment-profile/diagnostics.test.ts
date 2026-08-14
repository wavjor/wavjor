import { describe, expect, it } from "vitest";
import { buildProfileDiagnostics } from "@/features/investment-profile/diagnostics";
import { buildPersonalInvestmentProfileFixture } from "@/features/investment-profile/test-fixtures";
import { toDecisionUserProfile } from "@/features/investment-profile/normalize";
import { computePersonalInvestmentProfileCompleteness } from "@/features/investment-profile/completeness";

const NOW = "2026-08-15T00:00:00.000Z";

describe("buildProfileDiagnostics", () => {
  it("bundles raw, normalized, conflicts, completeness, and decision readiness from already-computed sources", () => {
    const raw = buildPersonalInvestmentProfileFixture({
      statedRiskLabel: "AGGRESSIVE",
      behavioralRiskReaction: "REDUCE_QUICKLY",
      portfolioDeclineTolerance: "UNDER_5",
    });
    const completeness = computePersonalInvestmentProfileCompleteness(raw, 0);
    const normalized = toDecisionUserProfile(raw, completeness, NOW);

    const diagnostics = buildProfileDiagnostics({ raw, normalized, completeness });

    expect(diagnostics.raw).toBe(raw);
    expect(diagnostics.normalized).toBe(normalized);
    expect(diagnostics.effectiveRiskProfile).toBe(raw.effectiveRiskProfile);
    expect(diagnostics.conflicts.hasConflict).toBe(raw.riskProfileConflict);
    expect(diagnostics.conflicts.reason).toBe(raw.riskProfileConflictReason);
    expect(diagnostics.decisionReadiness.ready).toBe(completeness.decisionReadyProfile);
    expect(diagnostics.decisionReadiness.missing).toBe(completeness.missingForDecisionReady);
  });

  it("never re-derives a conflict — reports exactly what the raw profile already computed", () => {
    const raw = buildPersonalInvestmentProfileFixture(); // no stated/behavioral signal at all -> no conflict
    const completeness = computePersonalInvestmentProfileCompleteness(raw, 0);
    const normalized = toDecisionUserProfile(raw, completeness, NOW);

    const diagnostics = buildProfileDiagnostics({ raw, normalized, completeness });
    expect(diagnostics.conflicts.hasConflict).toBe(false);
    expect(diagnostics.conflicts.reason).toBeNull();
  });
});
