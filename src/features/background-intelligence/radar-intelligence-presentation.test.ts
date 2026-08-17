import { describe, expect, it } from "vitest";
import {
  buildCauseWhatHappened,
  buildCauseWhyItMatters,
  buildRadarIntelligencePresentation,
  buildRadarWhatHappened,
} from "@/features/background-intelligence/radar-intelligence-presentation";
import {
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
  buildCauseSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";
import type { CauseDriver } from "@/features/cause-attribution/types";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";

function driver(overrides: Partial<CauseDriver> = {}): CauseDriver {
  return {
    driverType: "MOMENTUM",
    isCatalystLike: false,
    evidenceRefId: "ev-1",
    family: "market",
    direction: "POSITIVE",
    effectiveAt: "2026-08-12T00:00:00.000Z",
    observedAt: "2026-08-12T00:00:00.000Z",
    provenance: "LIVE",
    isSimulated: false,
    supportScore: 70,
    timing: "EVENT_DURING_MOVE",
    temporalFit: "STRONG",
    reasonCode: "fixture",
    headline: null,
    sourceName: null,
    sourceUrl: null,
    rawMetricValue: null,
    benchmarkSymbol: null,
    ...overrides,
  };
}

describe("radar-intelligence-presentation — buildRadarWhatHappened", () => {
  it("1. replaces generic 'positive development' wording with a specific, evidence-derived sentence", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "NVDA",
      direction: "POSITIVE",
      cause: buildCauseSnapshot({
        classification: "LIKELY_DRIVER",
        supportingDrivers: [
          driver({ driverType: "RELATIVE_STRENGTH" }),
          driver({ driverType: "MOMENTUM" }),
        ],
      }),
    });
    const text = buildRadarWhatHappened(record);
    expect(text).not.toContain("development");
    expect(text).toContain("NVDA");
    expect(text).toContain("relative strength");
    expect(text).toContain("momentum");
  });

  it("2. a forward thesis transition (EARLY_SETUP -> CONFIRMING) is described honestly as a transition", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "SMCI",
      thesis: buildThesisSnapshot({ state: "CONFIRMING", previousState: "EARLY_SETUP" }),
    });
    expect(buildRadarWhatHappened(record)).toBe(
      "SMCI moved from Early setup to Confirming as supporting market evidence strengthened.",
    );
  });

  it("3. a weakening transition mentions the specific weakened evidence", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "TSLA",
      thesis: buildThesisSnapshot({ state: "WEAKENING", previousState: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        supportingDrivers: [
          driver({ driverType: "MOMENTUM" }),
          driver({ driverType: "RELATIVE_STRENGTH" }),
        ],
      }),
    });
    expect(buildRadarWhatHappened(record)).toBe(
      "TSLA's supporting momentum and relative strength weakened, reducing support for the current thesis.",
    );
  });

  it("4. INVALIDATED renders the calm, honest invalidation sentence, never alarmist wording", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "RCON",
      thesis: buildThesisSnapshot({ state: "INVALIDATED", previousState: "WEAKENING" }),
    });
    expect(buildRadarWhatHappened(record)).toBe(
      "The evidence supporting RCON's setup no longer meets Wavjor's requirements.",
    );
  });

  it("5. insufficient live evidence produces the honest 'not strong enough to explain' fallback, never a fabricated cause", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "BTC",
      cause: null,
      evidenceQuality: { liveSupportingCount: 0, familyCount: 0, maxConfidenceScore: 0 },
    });
    expect(buildRadarWhatHappened(record)).toBe(
      "Wavjor detected a meaningful change, but the available evidence is not strong enough to explain it yet.",
    );
  });

  it("Production Semantic + Risk-Fit Cleanup V1 Phase 7 — the low-information fallback (summaryFacts present, no evidence phrase, no direction verb) is factual and action-first, never the old generic passive-voice line", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "ONDS",
      direction: "UNKNOWN",
      cause: null,
      summaryFacts: ["type=ASSET_MOVE"],
      evidenceQuality: { liveSupportingCount: 1, familyCount: 1, maxConfidenceScore: 40 },
    });
    const text = buildRadarWhatHappened(record);
    expect(text).toBe("ONDS showed a meaningful market move. Wavjor is tracking whether it changes the thesis.");
    expect(text).not.toContain("as it develops");
    expect(text).not.toMatch(/^ONDS moved and Wavjor is tracking the situation/);
  });
});

describe("radar-intelligence-presentation — buildRadarIntelligencePresentation", () => {
  it("6. every ThesisState renders a visible, distinct label — never collapsed to 'positive'/'negative'", () => {
    const states = [
      "EARLY_SETUP",
      "CONFIRMING",
      "CONFIRMED",
      "WEAKENING",
      "INVALIDATED",
      "RESOLVED",
    ] as const;
    const labels = states.map(
      (state) =>
        buildRadarIntelligencePresentation(
          buildRadarSituationRecordFixture({ thesis: buildThesisSnapshot({ state }) }),
        ).thesisLabel,
    );
    expect(new Set(labels).size).toBe(states.length);
    for (const label of labels) {
      expect(label).not.toBeNull();
      expect(label).not.toMatch(/^(positive|negative)$/i);
    }
  });

  it("7. CAUSE_UNKNOWN renders as the honest 'No verified cause found' label, not an error/empty state", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({ classification: "CAUSE_UNKNOWN", supportingDrivers: [] }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.cause?.label).toBe("No verified cause found");
    expect(presentation.cause?.confidenceScore).toBeNull();
  });

  it("8. CONFIRMED_CATALYST with a real headline surfaces the canonical event text, never a raw enum", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driver({
          driverType: "EARNINGS",
          isCatalystLike: true,
          headline: "Company raises full-year revenue guidance",
          sourceName: "Reuters",
        }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.cause?.label).toBe("Confirmed catalyst");
    expect(presentation.cause?.canonicalTitle).toBe("Company raises full-year revenue guidance");
    expect(presentation.cause?.summary).toBe("Company raises full-year revenue guidance");
    expect(presentation.cause?.source).toBe("Reuters");
  });

  it("9. DIRECTLY_AFFECTS_YOU with a real weight explains real portfolio exposure", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "BTC",
      personalRelevance: {
        relevanceClass: "DIRECTLY_AFFECTS_YOU",
        isHeld: true,
        isWatchlisted: false,
        portfolioWeightPercent: 42,
        riskAlignment: "ALIGNED",
        horizonAlignment: "ALIGNED",
        reasonCodes: ["fixture"],
      },
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.personalRelevance?.explanation).toBe(
      "You own BTC and it represents 42.0% of your portfolio.",
    );
  });

  it("10. BROADER_OPPORTUNITY explains the unowned/unwatched discovery relationship honestly", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "NVDA",
      personalRelevance: {
        relevanceClass: "BROADER_OPPORTUNITY",
        isHeld: false,
        isWatchlisted: false,
        portfolioWeightPercent: 0,
        riskAlignment: "UNKNOWN",
        horizonAlignment: "UNKNOWN",
        reasonCodes: ["fixture"],
      },
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.personalRelevance?.explanation).toBe(
      "You don't currently own or watch NVDA. Wavjor detected it as a broader market opportunity.",
    );
  });

  it("11. a NOT_ALIGNED_WITH_YOUR_RISK_PROFILE mismatch is visible and never hides the opportunity itself", () => {
    const record = buildRadarSituationRecordFixture({
      personalRelevance: {
        relevanceClass: "BROADER_OPPORTUNITY",
        isHeld: false,
        isWatchlisted: false,
        portfolioWeightPercent: 0,
        riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
        horizonAlignment: "UNKNOWN",
        reasonCodes: ["fixture"],
      },
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.personalRelevance?.riskAlignmentLabel).toBe(
      "Not aligned with your risk profile",
    );
    expect(presentation.personalRelevance).not.toBeNull();
  });

  it("12. REVIEW_RISK on a large held position explains the bullish-thesis-vs-exposure distinction, never implying contradiction", () => {
    const record = buildRadarSituationRecordFixture({
      personalRelevance: {
        relevanceClass: "DIRECTLY_AFFECTS_YOU",
        isHeld: true,
        isWatchlisted: false,
        portfolioWeightPercent: 40,
        riskAlignment: "ALIGNED",
        horizonAlignment: "ALIGNED",
        reasonCodes: ["fixture"],
      },
      decisionGuidance: {
        setupQuality: { score: 80, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [] },
        actionConfidence: { score: 60, band: "MODERATE", reasonCodes: [] },
        action: "REVIEW_RISK",
        strongActionEligibility: "BLOCKED_POLICY",
        positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
        reasonCodes: ["fixture"],
      },
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.decisionGuidance?.label).toBe("Review risk");
    expect(presentation.decisionGuidance?.explanation).toBe(
      "Market evidence remains constructive, but your current exposure makes additional risk the more important issue.",
    );
  });

  it("13. Setup Quality and Action Confidence are surfaced as two distinct scores, never combined", () => {
    const record = buildRadarSituationRecordFixture({
      decisionGuidance: {
        setupQuality: { score: 90, band: "EXCEPTIONAL", hardGateApplied: false, reasonCodes: [] },
        actionConfidence: { score: 48, band: "LOW", reasonCodes: [] },
        action: "MONITOR",
        strongActionEligibility: "BLOCKED_INSUFFICIENT_EVIDENCE",
        positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
        reasonCodes: ["fixture"],
      },
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.setupQuality).toEqual({
      score: 90,
      band: "EXCEPTIONAL",
      label: "Exceptional",
    });
    expect(presentation.actionConfidence).toEqual({ score: 48, band: "LOW", label: "Low" });
  });

  it("14. watchNext/confirmation/invalidation are derived from real supporting drivers, never invented numeric levels", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({
        supportingDrivers: [
          driver({ driverType: "MOMENTUM" }),
          driver({ driverType: "SECTOR_MOVE" }),
        ],
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.watchNext).toEqual(["momentum continuation", "sector support"]);
    expect(presentation.confirmationConditions).toEqual([
      "momentum continuation",
      "sector support",
    ]);
    expect(presentation.invalidationConditions).toEqual([
      "momentum reverses",
      "sector support breaks down",
    ]);
    for (const condition of [
      ...presentation.confirmationConditions,
      ...presentation.invalidationConditions,
    ]) {
      expect(condition).not.toMatch(/\$|\d+%|\d+\.\d/);
    }
  });

  it("15. no supporting drivers falls back to an honest generic condition, never an empty array", () => {
    const record = buildRadarSituationRecordFixture({ cause: null });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.confirmationConditions).toEqual(["additional supporting evidence appears"]);
    expect(presentation.invalidationConditions).toEqual([
      "a material contradiction emerges in the evidence",
    ]);
  });

  it("16. a real thesis transition produces a visible '{from} → {to}' label built only from persisted previousState", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING", previousState: "EARLY_SETUP" }),
    });
    expect(buildRadarIntelligencePresentation(record).thesisTransitionLabel).toBe(
      "Early setup → Confirming",
    );
  });

  it("17. no previousState never fabricates a transition — the label is null", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING", previousState: null }),
    });
    expect(buildRadarIntelligencePresentation(record).thesisTransitionLabel).toBeNull();
  });

  it("18. contradicting evidence is surfaced, never hidden", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({
        contradictingEvidence: [
          {
            evidenceRefId: "c1",
            driverType: "MOMENTUM",
            direction: "NEGATIVE",
            reasonCode: "fixture",
          },
        ],
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.contradictions).toEqual([
      "Momentum evidence points in the opposite direction.",
    ]);
  });

  it("19. assetHref points at the real symbol's asset page and is always secondary data, never the only output", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "AAPL" });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.assetHref).toBe("/assets/AAPL");
    expect(presentation.whatHappened.length).toBeGreaterThan(0);
  });

  it("20. a sector/market situation with no primarySymbol never fabricates an asset link", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: null, affectedAssets: [] });
    expect(buildRadarIntelligencePresentation(record).assetHref).toBeNull();
  });
});

describe("radar-intelligence-presentation — humanAction/thesisHealth (Action-First UX V1)", () => {
  it("21. humanAction and thesisHealth are both null when no context is supplied — exact pre-existing behavior", () => {
    const record = buildRadarSituationRecordFixture({ thesis: buildThesisSnapshot({ state: "CONFIRMED" }) });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.humanAction).toBeNull();
    expect(presentation.thesisHealth).toBeNull();
  });

  it("22. humanAction and thesisHealth are populated when context is supplied", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driver({ driverType: "EARNINGS", isCatalystLike: true }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record, {
      now: "2026-08-14T12:00:00.000Z",
      personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
      position: null,
    });
    expect(presentation.humanAction).not.toBeNull();
    expect(presentation.humanAction!.label.length).toBeGreaterThan(0);
    expect(presentation.thesisHealth).not.toBeNull();
    expect(presentation.thesisHealth!.label).toContain("·");
  });

  it("23. the rest of the presentation is unaffected by supplying humanActionContext", () => {
    const record = buildRadarSituationRecordFixture({ thesis: buildThesisSnapshot({ state: "CONFIRMED" }) });
    const without = buildRadarIntelligencePresentation(record);
    const withContext = buildRadarIntelligencePresentation(record, {
      now: "2026-08-14T12:00:00.000Z",
      personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
      position: null,
    });
    expect(withContext.whatHappened).toBe(without.whatHappened);
    expect(withContext.thesisLabel).toBe(without.thesisLabel);
    expect(withContext.cause).toEqual(without.cause);
  });
});

describe("radar-intelligence-presentation — canonical Human Action resolver (Production Decision Consistency Fix Phase 4/5)", () => {
  const BASE_CONTEXT = {
    now: "2026-08-14T12:00:00.000Z",
    personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
    position: null,
  };

  it("a fresh persisted DecisionSnapshot is preferred over recomputing from the record — this IS the fix for the same symbol showing different actions on different surfaces", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "ONDS",
      lastObservedAt: "2026-08-14T18:05:00.000Z",
      // The record's own thesis/setup context is deliberately STRONG here —
      // if the presentation recomputed from this record it would NOT reach
      // CONSIDER_SELLING. Only the snapshot should determine the action.
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "ONDS",
      action: "CONSIDER_SELLING",
      thesisHealthState: "WEAK",
      thesisHealthTrend: "STABLE",
      observedAt: "2026-08-14T18:05:00.000Z",
      owned: true,
    });

    const presentation = buildRadarIntelligencePresentation(record, { ...BASE_CONTEXT, latestSnapshot });

    expect(presentation.humanAction?.action).toBe("CONSIDER_SELLING");
    expect(presentation.humanActionSource).toBe("SNAPSHOT");
    // Thesis health label must ALSO come from the snapshot — action and
    // thesis-health context must share the same evaluation lineage (Phase 6),
    // never "Strong/Stable" label paired with a Sell that was actually WEAK.
    expect(presentation.thesisHealth?.label).toBe("Weak · Stable");
  });

  it("no snapshot for this symbol -> falls back to a live recompute, tagged FALLBACK_COMPUTED", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "NVDA",
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const presentation = buildRadarIntelligencePresentation(record, { ...BASE_CONTEXT, latestSnapshot: null });
    expect(presentation.humanActionSource).toBe("FALLBACK_COMPUTED");
    expect(presentation.humanAction).not.toBeNull();
  });

  it("a STALE snapshot (older than the record's own last observation) is never trusted — falls back to recompute instead", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "AAPL",
      lastObservedAt: "2026-08-14T18:05:00.000Z",
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const staleSnapshot = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "CONSIDER_SELLING",
      observedAt: "2026-08-10T00:00:00.000Z", // well before the record's own lastObservedAt
    });

    const presentation = buildRadarIntelligencePresentation(record, { ...BASE_CONTEXT, latestSnapshot: staleSnapshot });

    expect(presentation.humanActionSource).toBe("FALLBACK_COMPUTED");
  });

  it("a snapshot's confidence/reason/urgency/watchNext all flow through verbatim — no field silently swapped for a recomputed one", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "TSLA",
      lastObservedAt: "2026-08-14T18:05:00.000Z",
    });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "TSLA",
      action: "CONSIDER_SELLING",
      humanActionConfidence: "LOW",
      humanActionConfidenceScore: 36,
      urgency: "HIGH",
      reason: "Nothing has changed meaningfully since the last check, so this stays the same for now.",
      watchNext: ["Whether thesis health stabilizes or keeps deteriorating"],
      observedAt: "2026-08-14T18:05:00.000Z",
    });

    const presentation = buildRadarIntelligencePresentation(record, { ...BASE_CONTEXT, latestSnapshot });

    expect(presentation.humanAction?.confidencePercent).toBe(36);
    expect(presentation.humanAction?.urgency).toBe("HIGH");
    expect(presentation.humanAction?.reason).toBe(latestSnapshot.reason);
    expect(presentation.humanAction?.watchNext).toEqual(latestSnapshot.watchNext);
  });

  it("humanActionSource is null when no context is supplied at all (exact pre-existing behavior)", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "AAPL" });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.humanActionSource).toBeNull();
    expect(presentation.humanAction).toBeNull();
  });

  it("Opportunities staleness audit Part B/D — a snapshot evaluated ~22h ago (the exact reported production scenario) resolves to a STALE actionFreshness with a real lastEvaluatedAt, never presented as freshly validated", () => {
    const staleObservedAt = "2026-08-13T22:50:00.000Z"; // ~22h before `now` below
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "ONDS",
      // Radar's own evidence is equally old here (a genuinely quiet overnight
      // window, per the real production audit) — `isSnapshotFreshForRecord`
      // requires the snapshot to be at least as recent as the record.
      lastObservedAt: staleObservedAt,
    });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "ONDS",
      action: "CONSIDER_SELLING",
      reason: "The thesis has broken down.",
      stabilityHeld: true,
      observedAt: staleObservedAt,
      actionChangedAt: staleObservedAt,
    });
    const presentation = buildRadarIntelligencePresentation(record, {
      now: "2026-08-14T20:50:00.000Z",
      personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
      position: null,
      latestSnapshot,
    });

    expect(presentation.humanActionSource).toBe("SNAPSHOT");
    expect(presentation.lastEvaluatedAt).toBe(staleObservedAt);
    expect(presentation.actionFreshness?.state).toBe("STALE");
    // The action/reason truth is preserved verbatim — staleness is exposed
    // as a SEPARATE fact, never a silent downgrade of Human Action.
    expect(presentation.humanAction?.action).toBe("CONSIDER_SELLING");
    expect(presentation.humanAction?.reason).toBe("The thesis has broken down.");
    expect(presentation.humanAction?.stabilityStatusLabel).toBe("No meaningful change since the last evaluation.");
  });

  it("a same-tick evaluation resolves to a FRESH actionFreshness — the fresh/stale distinction is real, not always-stale", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "AAPL",
      lastObservedAt: "2026-08-14T18:05:00.000Z",
    });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "HOLD",
      observedAt: "2026-08-14T18:05:00.000Z",
    });
    const presentation = buildRadarIntelligencePresentation(record, { ...BASE_CONTEXT, now: "2026-08-14T18:05:00.000Z", latestSnapshot });
    expect(presentation.actionFreshness?.state).toBe("FRESH");
  });
});

describe("radar-intelligence-presentation — recentTransition (Position Protection & Decision Tracking V1)", () => {
  it("24. null when no recentTransitionContext is supplied — exact pre-existing behavior", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "AAPL" });
    expect(buildRadarIntelligencePresentation(record).recentTransition).toBeNull();
  });

  it("25. null when the symbol has no entry in recentTransitionsBySymbol", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "AAPL" });
    const presentation = buildRadarIntelligencePresentation(record, undefined, {
      recentTransitionsBySymbol: new Map([["NVDA", { headline: "Decision changed", subheadline: "Hold → Consider reducing", explanation: "x", occurredAt: "2026-08-14T12:00:00.000Z", severity: "HIGH" as const, toAction: "CONSIDER_REDUCING" as const }]]),
    });
    expect(presentation.recentTransition).toBeNull();
  });

  it("26. populated by symbol lookup when present, never computed from the record itself", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "AAPL" });
    const transition = { headline: "Decision changed", subheadline: "Hold → Consider reducing", explanation: "x", occurredAt: "2026-08-14T12:00:00.000Z", severity: "HIGH" as const, toAction: "CONSIDER_REDUCING" as const };
    const presentation = buildRadarIntelligencePresentation(record, undefined, {
      recentTransitionsBySymbol: new Map([["AAPL", transition]]),
    });
    expect(presentation.recentTransition).toEqual(transition);
  });

  it("27. null for a record with no primarySymbol, regardless of context", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: null });
    const presentation = buildRadarIntelligencePresentation(record, undefined, {
      recentTransitionsBySymbol: new Map([["AAPL", { headline: "x", subheadline: "y", explanation: "z", occurredAt: "2026-08-14T12:00:00.000Z", severity: "LOW" as const, toAction: "HOLD" as const }]]),
    });
    expect(presentation.recentTransition).toBeNull();
  });

  it("Production Decision Consistency Fix Phase 27/28 — a SUPERSEDED transition (toAction no longer matches the canonical current action) is suppressed when humanAction context IS supplied", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "TSLA", lastObservedAt: "2026-08-14T18:05:00.000Z" });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "TSLA",
      action: "HOLD", // current canonical action
      observedAt: "2026-08-14T18:05:00.000Z",
    });
    const staleTransition = {
      headline: "Decision changed",
      subheadline: "Hold → Consider selling",
      explanation: "x",
      occurredAt: "2026-08-14T10:00:00.000Z",
      severity: "CRITICAL" as const,
      toAction: "CONSIDER_SELLING" as const, // superseded — current action is now HOLD
    };
    const presentation = buildRadarIntelligencePresentation(
      record,
      {
        now: "2026-08-14T18:05:00.000Z",
        personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
        position: null,
        latestSnapshot,
      },
      { recentTransitionsBySymbol: new Map([["TSLA", staleTransition]]) },
    );
    expect(presentation.humanAction?.action).toBe("HOLD");
    expect(presentation.recentTransition).toBeNull();
  });

  it("a transition whose toAction MATCHES the canonical current action, AND that changed at THIS evaluation, is shown", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "TSLA", lastObservedAt: "2026-08-14T18:05:00.000Z" });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "TSLA",
      action: "CONSIDER_SELLING",
      observedAt: "2026-08-14T18:05:00.000Z",
      // P0 hotfix — the action must have changed AT this evaluation for a
      // "Changed from X" badge to be coherent; a fixture that only sets
      // `observedAt` (leaving `actionChangedAt` at its unrelated base-fixture
      // default) doesn't represent a real "just changed" snapshot.
      actionChangedAt: "2026-08-14T18:05:00.000Z",
    });
    const currentTransition = {
      headline: "Decision changed",
      subheadline: "Hold → Consider selling",
      explanation: "x",
      occurredAt: "2026-08-14T18:00:00.000Z",
      severity: "CRITICAL" as const,
      toAction: "CONSIDER_SELLING" as const,
    };
    const presentation = buildRadarIntelligencePresentation(
      record,
      {
        now: "2026-08-14T18:05:00.000Z",
        personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
        position: null,
        latestSnapshot,
      },
      { recentTransitionsBySymbol: new Map([["TSLA", currentTransition]]) },
    );
    expect(presentation.recentTransition).toEqual(currentTransition);
  });

  it("P0 hotfix — a real transition that happened on a PRIOR evaluation (action unchanged since) is suppressed, even though toAction still matches the current action and hasn't been superseded", () => {
    // Reproduces the exact live production bug: ONDS/TSLA/AAPL showed
    // "Changed from Hold" (a real Hold->Sell transition from ~45 minutes /
    // several ticks earlier) simultaneously with "Nothing has changed
    // meaningfully since the last check" (the CURRENT tick's own stable,
    // no-op reason) — two true statements about DIFFERENT time windows,
    // presented as one incoherent card. The `toAction === current action`
    // check alone (pre-existing) does not catch this: the transition is
    // still the most recent one and hasn't been superseded by anything
    // newer, so it passed that check. `recentTransitionsBySymbol`'s own
    // lookback window is 7 DAYS (`recent-transitions.ts`), so without this
    // additional check ANY position that transitioned once and then held
    // steady would show a stale "Changed from X" badge for up to a week.
    const record = buildRadarSituationRecordFixture({ primarySymbol: "ONDS", lastObservedAt: "2026-08-14T20:50:00.000Z" });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "ONDS",
      action: "CONSIDER_SELLING",
      reason: "Nothing has changed meaningfully since the last check, so this stays the same for now.",
      observedAt: "2026-08-14T20:50:00.000Z",
      actionChangedAt: "2026-08-14T20:05:00.000Z", // changed 45 minutes ago, NOT this tick
    });
    const staleButUnsupersededTransition = {
      headline: "Decision changed",
      subheadline: "Hold → Consider selling",
      explanation: "The thesis broke down.",
      occurredAt: "2026-08-14T20:05:00.000Z",
      severity: "CRITICAL" as const,
      toAction: "CONSIDER_SELLING" as const, // matches current action — never superseded
    };
    const presentation = buildRadarIntelligencePresentation(
      record,
      {
        now: "2026-08-14T20:50:00.000Z",
        personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
        position: null,
        latestSnapshot,
      },
      { recentTransitionsBySymbol: new Map([["ONDS", staleButUnsupersededTransition]]) },
    );
    // The forbidden combination the P0 report named: current action shown
    // with a "nothing changed" reason must NEVER simultaneously carry a
    // "Changed from X" badge.
    expect(presentation.humanAction?.reason).toBe(
      "Nothing has changed meaningfully since the last check, so this stays the same for now.",
    );
    expect(presentation.recentTransition).toBeNull();
  });

  it("the FALLBACK_COMPUTED path (no latestSnapshot) keeps its exact pre-existing behavior — the new freshness gate only applies to the canonical SNAPSHOT-sourced path", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "AAPL" });
    const transition = {
      headline: "Decision changed",
      subheadline: "Hold → Consider reducing",
      explanation: "x",
      occurredAt: "2026-08-10T12:00:00.000Z", // days old
      severity: "HIGH" as const,
      toAction: "CONSIDER_REDUCING" as const,
    };
    const presentation = buildRadarIntelligencePresentation(
      record,
      {
        now: "2026-08-14T18:05:00.000Z",
        personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
        position: null,
        // No latestSnapshot supplied at all -> FALLBACK_COMPUTED path (or
        // humanAction: null if the fallback computation itself finds
        // nothing) -> the humanActionSource !== "SNAPSHOT" guard means this
        // transition is judged only by the pre-existing toAction check.
      },
      { recentTransitionsBySymbol: new Map([["AAPL", transition]]) },
    );
    // Whatever humanAction resolves to here, the freshness gate must not
    // have been the reason recentTransition was nulled — only a genuine
    // toAction mismatch (or humanAction being unavailable) should do that,
    // exactly like before this hotfix.
    if (!presentation.humanAction || presentation.humanAction.action === "CONSIDER_REDUCING") {
      expect(presentation.recentTransition).toEqual(transition);
    }
  });
});

describe("News Intelligence V2 — buildCauseWhatHappened / buildCauseWhyItMatters", () => {
  it("A. a catalyst-like driver (EARNINGS) produces a neutral, deterministic sentence — never the raw sensational headline", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "TSLA",
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driver({
          driverType: "EARNINGS",
          isCatalystLike: true,
          headline: "TSLA STOCK CRASHES as earnings DISASTER shocks Wall Street",
          sourceName: "Reuters",
          sourceUrl: "https://example.com/a",
        }),
      }),
    });
    expect(buildCauseWhatHappened(record)).toBe("TSLA reported earnings results.");
    expect(buildCauseWhatHappened(record)).not.toMatch(/DISASTER|CRASHES|shocks/i);
    expect(buildCauseWhyItMatters(record)).toBe(
      "Earnings results can materially change the near-term outlook and the current thesis.",
    );
  });

  it("honestly returns null (never fabricates) when no primary driver exists", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({ classification: "CAUSE_UNKNOWN", primaryDriver: null }),
    });
    expect(buildCauseWhatHappened(record)).toBeNull();
    expect(buildCauseWhyItMatters(record)).toBeNull();
  });

  it("D. an UNKNOWN driver type produces no phrase (honest silence over a guess)", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({ primaryDriver: driver({ driverType: "UNKNOWN" }) }),
    });
    expect(buildCauseWhatHappened(record)).toBeNull();
    expect(buildCauseWhyItMatters(record)).toBeNull();
  });

  it("a technical (non-catalyst-like) driver still produces an honest sentence, distinct wording from a catalyst", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "NVDA",
      cause: buildCauseSnapshot({
        primaryDriver: driver({ driverType: "RELATIVE_STRENGTH", isCatalystLike: false }),
      }),
    });
    expect(buildCauseWhatHappened(record)).toBe("NVDA showed a relative-strength move versus peers.");
  });
});

describe("News Intelligence V2 — buildCausePresentation data quality + provenance (Phase 34/38)", () => {
  it("G. headline + source name present -> COMPLETE, and the real source URL is preserved", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({
        primaryDriver: driver({
          driverType: "EARNINGS",
          headline: "Apple reports quarterly results",
          sourceName: "Bloomberg",
          sourceUrl: "https://example.com/apple-earnings",
        }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.cause?.dataQuality).toBe("COMPLETE");
    expect(presentation.cause?.sourceUrl).toBe("https://example.com/apple-earnings");
  });

  it("only a headline (no source name) -> PARTIAL", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({
        primaryDriver: driver({ driverType: "GUIDANCE", headline: "Company updates guidance", sourceName: null }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.cause?.dataQuality).toBe("PARTIAL");
  });

  it("no primary driver at all -> MINIMAL, sourceUrl null (never fabricated)", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({ classification: "CAUSE_UNKNOWN", primaryDriver: null }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.cause?.dataQuality).toBe("MINIMAL");
    expect(presentation.cause?.sourceUrl).toBeNull();
  });

  it("D. CAUSE_UNKNOWN still uses the existing honest label — 'No verified cause found', never a false causal claim", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({ classification: "CAUSE_UNKNOWN", primaryDriver: null }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.cause?.label).toBe("No verified cause found");
    expect(presentation.cause?.whatHappened).toBeNull();
  });

  it("backward compatibility — summary/canonicalTitle/label/confidenceScore are unchanged by the new fields", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "TSLA",
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        confidenceScore: 82,
        primaryDriver: driver({ driverType: "EARNINGS", headline: "Tesla beats on earnings", sourceName: "Reuters" }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.cause?.summary).toBe("Tesla beats on earnings");
    expect(presentation.cause?.canonicalTitle).toBe("Tesla beats on earnings");
    expect(presentation.cause?.confidenceScore).toBe(82);
  });
});

describe("radar-intelligence-presentation — cause.thesisImpact (Part 5 §5/§8/§9)", () => {
  const CONTEXT = {
    now: "2026-08-14T12:00:00.000Z",
    personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
    position: null,
  };

  it("null when no humanActionContext is supplied at all (SNAPSHOT-free, no live recompute to classify against)", () => {
    const record = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driver({
          driverType: "EARNINGS",
          headline: "Company beats on earnings",
          sourceName: "Reuters",
          direction: "POSITIVE",
        }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.cause?.thesisImpact).toBeNull();
  });

  it("a real, complete-data-quality supportive catalyst classifies as THESIS_SUPPORTING", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driver({
          driverType: "EARNINGS",
          headline: "Company beats on earnings",
          sourceName: "Reuters",
          direction: "POSITIVE",
          evidenceRefId: "ev-earnings-1",
        }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record, CONTEXT);
    expect(presentation.cause?.dataQuality).toBe("COMPLETE");
    expect(presentation.cause?.thesisImpact).toBe("THESIS_SUPPORTING");
  });

  it("MINIMAL data quality (no headline, no source) caps thesisImpact to INSUFFICIENT_EVIDENCE regardless of direction -- 'never show strong thesis relation based only on weak headline evidence'", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driver({
          driverType: "EARNINGS",
          headline: null,
          sourceName: null,
          direction: "POSITIVE",
          evidenceRefId: "ev-minimal-1",
        }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record, CONTEXT);
    expect(presentation.cause?.dataQuality).toBe("MINIMAL");
    expect(presentation.cause?.thesisImpact).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("a non-catalyst driver type (MOMENTUM, never mapped to NEWS_CATALYST) has no matching evidence -- thesisImpact stays null, never a fabricated relation for non-news evidence", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        classification: "LIKELY_DRIVER",
        primaryDriver: driver({ driverType: "MOMENTUM", direction: "POSITIVE" }),
      }),
    });
    const presentation = buildRadarIntelligencePresentation(record, CONTEXT);
    expect(presentation.cause?.thesisImpact).toBeNull();
  });

  // Follow-up from Part 5's own final report: thesisImpact was previously
  // only populated on the FALLBACK_COMPUTED path -- the more common
  // SNAPSHOT path (a fresh persisted decision) showed nothing. Fixed via a
  // side-channel zero-I/O computation that never touches the snapshot-
  // sourced humanAction/thesisHealth fields.
  it("a real supportive catalyst is also classified on the SNAPSHOT path -- humanAction/thesisHealth stay snapshot-sourced, thesisImpact is a side channel", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "ONDS",
      lastObservedAt: "2026-08-14T18:05:00.000Z",
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driver({
          driverType: "EARNINGS",
          headline: "Company beats on earnings",
          sourceName: "Reuters",
          direction: "POSITIVE",
          evidenceRefId: "ev-snapshot-path-1",
        }),
      }),
    });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "ONDS",
      action: "CONSIDER_SELLING",
      thesisHealthState: "WEAK",
      thesisHealthTrend: "STABLE",
      observedAt: "2026-08-14T18:05:00.000Z",
      owned: true,
    });

    const presentation = buildRadarIntelligencePresentation(record, { ...CONTEXT, latestSnapshot });

    expect(presentation.humanActionSource).toBe("SNAPSHOT");
    // The canonical resolver's own rule is untouched: action and thesis-health
    // label still come from the snapshot, never recomputed.
    expect(presentation.humanAction?.action).toBe("CONSIDER_SELLING");
    expect(presentation.thesisHealth?.label).toBe("Weak · Stable");
    // But thesisImpact -- previously always null here -- is now real.
    expect(presentation.cause?.dataQuality).toBe("COMPLETE");
    expect(presentation.cause?.thesisImpact).toBe("THESIS_SUPPORTING");
  });

  it("a side-channel computation failure on the SNAPSHOT path degrades to no badge, never to a fabricated relation or a changed decision", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "ONDS",
      lastObservedAt: "2026-08-14T18:05:00.000Z",
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: null, // no cause at all -- buildThesisContext still succeeds, but there's nothing to classify
    });
    const latestSnapshot = buildDecisionSnapshotFixture({
      symbol: "ONDS",
      action: "HOLD",
      thesisHealthState: "HEALTHY",
      thesisHealthTrend: "STABLE",
      observedAt: "2026-08-14T18:05:00.000Z",
      owned: true,
    });

    const presentation = buildRadarIntelligencePresentation(record, { ...CONTEXT, latestSnapshot });

    expect(presentation.humanActionSource).toBe("SNAPSHOT");
    expect(presentation.humanAction?.action).toBe("HOLD");
    expect(presentation.cause).toBeNull();
  });
});

describe("radar-intelligence-presentation — Wavjor Radar Expansion: regimeAlignment", () => {
  it("REGIME_UNKNOWN when the 4th (regime) parameter is omitted -- every pre-existing call site keeps working unchanged", () => {
    const record = buildRadarSituationRecordFixture({ direction: "POSITIVE" });
    const presentation = buildRadarIntelligencePresentation(record);
    expect(presentation.regimeAlignment).toBe("REGIME_UNKNOWN");
    expect(presentation.regimeAlignmentLabel).toBe("Broader market trend unavailable");
  });

  it("ALIGNED_WITH_REGIME when a live POSITIVE situation coincides with a real TREND_UP regime", () => {
    const record = buildRadarSituationRecordFixture({ direction: "POSITIVE" });
    const presentation = buildRadarIntelligencePresentation(record, undefined, undefined, {
      trend: "TREND_UP",
      volatility: "NORMAL_VOL",
      indexSymbol: "SPX",
      windowTradingDays: 60,
      totalReturnPercent: 8,
      dailyVolatilityPercent: 1,
    });
    expect(presentation.regimeAlignment).toBe("ALIGNED_WITH_REGIME");
  });

  it("CONTRARY_TO_REGIME when a live NEGATIVE situation fights a real TREND_UP regime -- context only, never overrides humanAction", () => {
    const record = buildRadarSituationRecordFixture({ direction: "NEGATIVE" });
    const presentation = buildRadarIntelligencePresentation(record, undefined, undefined, {
      trend: "TREND_UP",
      volatility: "HIGH_VOL",
      indexSymbol: "SPX",
      windowTradingDays: 60,
      totalReturnPercent: 8,
      dailyVolatilityPercent: 3,
    });
    expect(presentation.regimeAlignment).toBe("CONTRARY_TO_REGIME");
    expect(presentation.humanAction).toBeNull(); // no humanActionContext supplied -> unaffected by regime either way
  });

  it("explicit null regime (a degraded live fetch) behaves identically to omitting it", () => {
    const record = buildRadarSituationRecordFixture({ direction: "POSITIVE" });
    const presentation = buildRadarIntelligencePresentation(record, undefined, undefined, null);
    expect(presentation.regimeAlignment).toBe("REGIME_UNKNOWN");
  });
});
