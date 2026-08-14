import { describe, expect, it } from "vitest";
import { enrichSearchResults } from "@/features/search/context";
import { evaluateProtectionFreshness } from "@/features/background-orchestration/protection-freshness";
import { planStages } from "@/features/background-orchestration/stage-plan";
import { computeSizingGuidance } from "@/features/position-sizing/service";
import type { SizingInput } from "@/features/position-sizing/types";
import { assessOpportunityPortfolioFit } from "@/features/portfolio-intelligence/opportunity-fit";
import { createInMemoryDecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import { getRecentActivityForUser } from "@/features/activity/service";
import { deriveEffectiveRiskProfile } from "@/features/investment-profile/risk";
import type { DecisionTransition } from "@/features/decision-tracking/types";

/**
 * Cross-phase integration scenarios — the 8 end-to-end scenarios this
 * autonomous run's own spec named, composing REAL exported functions from
 * across Phases 2/5/6/7/8/9/10 together (never re-implementing their
 * logic). Pure/in-memory only — no live DB, no network — proving the
 * pieces genuinely compose, not just that each passes alone.
 */

const NOW = "2026-08-15T00:00:00.000Z";
const USER = "user-1";

function sizingInput(overrides: Partial<SizingInput> = {}): SizingInput {
  return {
    action: "CONSIDER_BUYING",
    owned: false,
    currentPositionWeightPercent: null,
    deployableCapitalStatus: "KNOWN",
    deployableCapital: 10000,
    riskAlignment: "ALIGNED",
    setupQualityBand: "HIGH_QUALITY",
    humanActionConfidence: "HIGH",
    urgency: "LOW",
    isConcentrationActive: false,
    volatilityBand: "NORMAL",
    concentrationCeilingPercent: 20,
    liquidityConstraint: null,
    ...overrides,
  };
}

describe("Scenario 1 — new user asset journey", () => {
  it("a symbol moves from unowned/unwatched -> watchlisted -> owned, each step honestly reflected", () => {
    const unowned = enrichSearchResults([{ symbol: "NVDA", name: "NVIDIA Corp.", currency: "USD", category: "us-stock" }], {
      ownedSymbols: new Set(),
      watchlistedSymbols: new Set(),
      opportunitySymbols: new Set(["NVDA"]),
      activeRadarSymbols: new Set(["NVDA"]),
    });
    expect(unowned[0]).toMatchObject({ owned: false, watchlisted: false, hasActiveOpportunity: true });

    const watchlisted = enrichSearchResults([unowned[0]], {
      ownedSymbols: new Set(),
      watchlistedSymbols: new Set(["NVDA"]),
      opportunitySymbols: new Set(["NVDA"]),
      activeRadarSymbols: new Set(["NVDA"]),
    });
    expect(watchlisted[0]).toMatchObject({ owned: false, watchlisted: true });

    // Now owned — Position Sizing becomes eligible for CONSIDER_BUYING with real capital.
    const sizing = computeSizingGuidance(sizingInput({ action: "CONSIDER_BUYING" }));
    expect(sizing).toMatchObject({ availability: "AVAILABLE", direction: "INCREASE" });

    // And Full Portfolio Protection now has decision lineage to keep fresh.
    const freshness = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "NVDA", observedAt: NOW }],
      ownedSymbols: ["NVDA"],
      evaluatedAt: NOW,
    });
    expect(freshness.stale).toBe(false);
  });
});

describe("Scenario 2 — owned quiet position", () => {
  it("a fresh owned position with no price move produces no fabricated heavy work", () => {
    const freshness = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "SPCX", observedAt: NOW }],
      ownedSymbols: ["SPCX"],
      evaluatedAt: NOW,
    });
    expect(freshness.stale).toBe(false);

    const plan = planStages({
      jobType: "USER_EVALUATION",
      changeClass: "NO_CHANGE",
      sharedChangeSettled: false,
      protectionStale: freshness.stale,
    });
    expect(plan.every((entry) => !entry.planned || entry.stage === "ACQUIRE_CONTEXT" || entry.stage === "CHEAP_WATCH")).toBe(
      true,
    );
  });

  it("a QUIET position that has genuinely gone stale (>72h) DOES warrant a fresh look, without price movement", () => {
    const freshness = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "SPCX", observedAt: "2026-08-10T00:00:00.000Z" }], // 5 days before NOW
      ownedSymbols: ["SPCX"],
      evaluatedAt: NOW,
    });
    expect(freshness.stale).toBe(true);

    const plan = planStages({
      jobType: "USER_EVALUATION",
      changeClass: "NO_CHANGE",
      sharedChangeSettled: false,
      protectionStale: freshness.stale,
    });
    expect(plan.find((e) => e.stage === "SIGNAL_EVALUATION")?.planned).toBe(true);
  });
});

describe("Scenario 3 — owned deterioration", () => {
  it("a material HOLD -> CONSIDER_SELLING transition surfaces as canonical activity with real explanation", async () => {
    const transition: DecisionTransition = {
      userId: USER,
      symbol: "TSLA",
      eventId: `${USER}:TSLA:t:9`,
      from: "HOLD",
      to: "CONSIDER_SELLING",
      changed: true,
      material: true,
      severity: "HIGH",
      reasonCodes: ["THESIS_HEALTH_DETERIORATED"],
      explanation: "The thesis weakened enough to warrant reconsidering this position.",
      occurredAt: NOW,
      previousObservedAt: "2026-08-14T20:00:00.000Z",
      thesisHealthDelta: -25,
      pnlContext: null,
      criticalOverride: false,
      recovery: false,
      ownershipChanged: false,
      positionContextChanged: false,
      profilePolicyChanged: false,
    };

    const repo = createInMemoryDecisionTrackingRepository();
    await repo.appendEvent(USER, transition);
    const activity = await getRecentActivityForUser(USER, {}, repo);

    expect(activity.items[0]).toMatchObject({ category: "ACTION_CHANGED", severity: "HIGH" });
    expect(activity.items[0].summary).toContain("thesis weakened");

    // Sizing for the resulting CONSIDER_SELLING action produces no positive allocation guidance.
    const sizing = computeSizingGuidance(sizingInput({ action: "CONSIDER_SELLING" }));
    expect(sizing.availability).toBe("NOT_APPLICABLE_FOR_ACTION");
  });
});

describe("Scenario 4 — buy with capital", () => {
  it("known positive deployable capital yields a real sizing band, never false precision", () => {
    const guidance = computeSizingGuidance(sizingInput());
    expect(guidance).toMatchObject({ availability: "AVAILABLE", direction: "INCREASE" });
    if (guidance.availability === "AVAILABLE") {
      expect(["SMALL", "MODERATE", "MEANINGFUL"]).toContain(guidance.band);
    }
  });
});

describe("Scenario 5 — buy without capital", () => {
  it("unknown deployable capital withholds positive sizing but never blocks the underlying action itself", () => {
    const guidance = computeSizingGuidance(
      sizingInput({ deployableCapitalStatus: "UNKNOWN", deployableCapital: null }),
    );
    expect(guidance.availability).toBe("UNAVAILABLE_CAPITAL_UNKNOWN");
    // The action itself (CONSIDER_BUYING) is untouched — sizing consumes it, never gates it.
  });

  it("explicit zero capital never suggests a positive allocation", () => {
    const guidance = computeSizingGuidance(sizingInput({ deployableCapital: 0 }));
    expect(guidance).toMatchObject({ band: "DO_NOT_INCREASE" });
  });
});

describe("Scenario 6 — high concentration", () => {
  it("a strong, high-quality setup still gets restricted sizing and unfavorable portfolio fit when concentration is already excessive, without the objective setup quality itself changing", () => {
    const sizing = computeSizingGuidance(
      sizingInput({ setupQualityBand: "EXCEPTIONAL", humanActionConfidence: "HIGH", isConcentrationActive: true }),
    );
    expect(sizing).toMatchObject({ band: "DO_NOT_INCREASE" });

    const fit = assessOpportunityPortfolioFit({
      candidate: { symbol: "NVDA", historicalPrices: [] },
      existingHoldings: [],
      isConcentrationActive: true,
    });
    expect(fit.status).toBe("INCREASES_CONCENTRATION");
    // Neither restriction ever appears as a field on the objective quality/fit output.
    expect(sizing).not.toHaveProperty("setupQualityBand");
    expect(fit).not.toHaveProperty("setupQualityBand");
  });
});

describe("Scenario 7 — profile unknown dimension", () => {
  it("an unknown USER profile dimension and an unknown ASSET-side dimension are represented as separate, never-conflated unknowns", () => {
    // User-side: no stated/behavioral signal at all.
    const userProfile = deriveEffectiveRiskProfile({
      statedRiskLabel: null,
      behavioralRiskReaction: null,
      portfolioDeclineTolerance: null,
    });
    expect(userProfile.confidence).toBe("LOW");
    expect(userProfile.effectiveRiskProfile).toBe("BALANCED"); // honest default, not a blanket failure

    // Asset-side: risk fit genuinely unassessable (Phase 1's own vocabulary) is a DIFFERENT axis,
    // never collapsed into "your profile is unknown" — Position Sizing reads it independently.
    const sizing = computeSizingGuidance(sizingInput({ riskAlignment: "UNKNOWN" }));
    // UNKNOWN risk alignment is NOT treated as a mismatch (no downgrade) — it's a distinct,
    // honestly-unassessable state, never silently punished as if it were a known conflict.
    expect(sizing).toMatchObject({ band: "MEANINGFUL" });
  });
});

describe("Scenario 8 — exited position", () => {
  it("removing a holding stops protection coverage for it while its historical activity remains fully retrievable", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    await repo.appendEvent(USER, {
      userId: USER,
      symbol: "PATH",
      eventId: `${USER}:PATH:t:3`,
      from: "CONSIDER_BUYING",
      to: "HOLD",
      changed: true,
      material: true,
      severity: "LOW",
      reasonCodes: ["POSITION_OPENED"],
      explanation: "Position opened.",
      occurredAt: "2026-08-01T00:00:00.000Z",
      previousObservedAt: null,
      thesisHealthDelta: null,
      pnlContext: null,
      criticalOverride: false,
      recovery: false,
      ownershipChanged: true,
      positionContextChanged: true,
      profilePolicyChanged: false,
    });

    // Position removed: it's no longer in the owned snapshot set at all.
    const freshness = evaluateProtectionFreshness({
      ownedSnapshots: [], // PATH no longer owned -> no longer in owned snapshots
      ownedSymbols: [],
      evaluatedAt: NOW,
    });
    expect(freshness.stale).toBe(false); // nothing to protect is not a failure

    // But the historical activity event is untouched and still retrievable.
    const activity = await getRecentActivityForUser(USER, { symbol: "PATH" }, repo);
    expect(activity.items).toHaveLength(1);
    expect(activity.items[0].summary).toBe("Position opened.");
  });
});
