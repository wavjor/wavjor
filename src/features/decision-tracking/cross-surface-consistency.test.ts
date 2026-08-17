import { describe, expect, it } from "vitest";
import { composeDashboardToday } from "@/components/dashboard/today-composer";
import { buildRadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import { buildHumanActionPresentationFromSnapshot } from "@/features/decision-tracking/presentation";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";
import { buildRadarSituationRecordFixture } from "@/features/thesis-lifecycle/test-fixtures";

/**
 * Production Decision Consistency Fix Phase 34/35/36 — the permanent
 * regression canary. Given the SAME persisted `DecisionSnapshot` for a
 * user+symbol, every surface that renders a "current Human Action" must
 * agree — Dashboard Today (reads the snapshot directly), Opportunities/
 * Radar card/Intelligence Drawer (all funnel through
 * `buildRadarIntelligencePresentation`'s canonical resolver, which now
 * prefers the same snapshot). This is the exact invariant whose violation
 * produced the reported production bug: the same symbol showing
 * CONSIDER_SELLING on Dashboard and WAIT on Opportunities.
 */
describe("Cross-surface decision consistency canary", () => {
  const ONDS_SNAPSHOT = buildDecisionSnapshotFixture({
    symbol: "ONDS",
    action: "CONSIDER_SELLING",
    owned: true,
    humanActionConfidence: "LOW",
    humanActionConfidenceScore: 36,
    urgency: "HIGH",
    thesisHealthState: "WEAK",
    thesisHealthTrend: "STABLE",
    reason: "Nothing has changed meaningfully since the last check, so this stays the same for now.",
    observedAt: "2026-08-14T18:05:00.000Z",
  });

  // Deliberately a record whose OWN content (setup quality, thesis lifecycle
  // state) looks strong — a fresh recompute over it would NOT reach
  // CONSIDER_SELLING. Every surface must still agree with the snapshot.
  const ONDS_RECORD = buildRadarSituationRecordFixture({
    primarySymbol: "ONDS",
    lastObservedAt: "2026-08-14T18:05:00.000Z",
    relevance: { tier: "OWNED", personalImpact: 90, reasons: ["fixture"] },
  });

  const HUMAN_ACTION_CONTEXT = {
    now: "2026-08-14T18:05:00.000Z",
    personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
    position: null,
    latestSnapshot: ONDS_SNAPSHOT,
  };

  it("ownership+action invariant — Dashboard Today, and the shared Radar/Opportunities/Drawer presentation, agree on the exact same canonical action — locale-independent by construction, since Dashboard Today now carries the raw enum, never a pre-baked label", () => {
    const today = composeDashboardToday({ snapshots: [ONDS_SNAPSHOT], recentTransitions: [] });
    const dashboardAction = today.items[0].action;

    // The SAME function `opportunity-card.tsx`, `wavjor-radar.tsx`, and
    // `radar-intelligence-drawer.tsx` all consume — standing in for all
    // three since they share this one presentation object.
    const sharedPresentation = buildRadarIntelligencePresentation(ONDS_RECORD, HUMAN_ACTION_CONTEXT);
    const sharedAction = sharedPresentation.humanAction?.action;

    expect(dashboardAction).toBe("CONSIDER_SELLING");
    expect(sharedAction).toBe("CONSIDER_SELLING");
    expect(dashboardAction).toBe(sharedAction);
    expect(sharedPresentation.humanActionSource).toBe("SNAPSHOT");
  });

  it("never falls back to a structurally-impossible WAIT for an owned position across any surface", () => {
    const today = composeDashboardToday({ snapshots: [ONDS_SNAPSHOT], recentTransitions: [] });
    const sharedPresentation = buildRadarIntelligencePresentation(ONDS_RECORD, HUMAN_ACTION_CONTEXT);

    expect(today.items[0].action).not.toBe("WAIT");
    expect(sharedPresentation.humanAction?.action).not.toBe("WAIT");
  });

  it("confidence, urgency, and reason are identical across the two independent construction paths (snapshot-direct vs canonical-resolver)", () => {
    const directPresentation = buildHumanActionPresentationFromSnapshot(ONDS_SNAPSHOT);
    const resolverPresentation = buildRadarIntelligencePresentation(ONDS_RECORD, HUMAN_ACTION_CONTEXT).humanAction;

    expect(resolverPresentation?.confidencePercent).toBe(directPresentation.confidencePercent);
    expect(resolverPresentation?.urgency).toBe(directPresentation.urgency);
    expect(resolverPresentation?.reason).toBe(directPresentation.reason);
    expect(resolverPresentation?.action).toBe(directPresentation.action);
  });

  it("thesis health label shares the same evaluation lineage as the action — never 'Strong/Stable' paired with a Sell that was actually Weak", () => {
    const sharedPresentation = buildRadarIntelligencePresentation(ONDS_RECORD, HUMAN_ACTION_CONTEXT);
    expect(sharedPresentation.thesisHealth?.label).toBe("Weak · Stable");
    expect(sharedPresentation.thesisHealth?.label).not.toContain("Strong");
  });
});
