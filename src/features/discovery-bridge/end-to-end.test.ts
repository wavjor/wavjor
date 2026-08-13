import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/radar-engine/persistence", () => ({
  getRadarRepository: vi.fn(async () => {
    throw new Error("real persistence must not be reached from tests");
  }),
}));

import { runRadarEngine } from "@/features/radar-engine/service";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import {
  buildRadarFusedSituation,
  RADAR_FIXTURE_EVALUATED_AT,
} from "@/features/radar-engine/test-fixtures";
import { buildEvidenceView } from "@/features/evidence-view/builder";
import { evaluateOutcome } from "@/features/outcome-evaluation/evaluator";
import { detectRadarTransitions } from "@/features/radar-notifications/detector";
import {
  classifyRadarAttention,
  radarToBackgroundItem,
} from "@/features/background-intelligence/presentation";
import { buildRadarCandidates } from "@/components/dashboard/wavjor-radar-helpers";
import { buildDiscoveryCandidate } from "@/features/discovery-bridge/test-fixtures";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Final Bridge Phase — the two required end-to-end
 * scenarios from the bridge spec, run through the REAL, unmocked, composed
 * `runRadarEngine()` (Radar lifecycle -> Thesis -> Personal Relevance ->
 * Decision Guidance, exactly as production wires it) with an injected
 * `discoveryCandidates` list. No stage is mocked/stubbed — this is the
 * strongest possible proof the bridge actually works end to end, not just
 * that its individual pieces compile.
 */

function emptyContext(): WavjorIntelligenceContext {
  return {
    stories: [],
    signals: [],
    generatedAt: RADAR_FIXTURE_EVALUATED_AT,
    brain: null,
    fusedSituations: [],
    fusionMeta: {
      hasVerifiedLiveEventEvidence: false,
      hasSimulatedEventEvidence: false,
      hasMacroEvidence: false,
    },
  };
}

describe("discovery-bridge — Scenario A: unknown symbol never owned/watched", () => {
  it("NVDA discovered globally, never held/watched, becomes a real, persisted, personalized BROADER_OPPORTUNITY RadarSituationRecord", async () => {
    const repository = createInMemoryRadarRepository();
    const nvda: GlobalCandidateState = buildDiscoveryCandidate({ symbol: "NVDA" });

    const result = await runRadarEngine({
      userId: "user-a",
      context: emptyContext(),
      wavjorSignals: [],
      holdings: [],
      watchlistSymbols: [],
      evaluatedAt: RADAR_FIXTURE_EVALUATED_AT,
      repository,
      discoveryCandidates: [nvda],
    });

    expect(result.situations).toHaveLength(1);
    const situation = result.situations[0];

    // RADAR MATERIALIZATION + relevance/area (Radar's own frozen tier).
    expect(situation.primarySymbol).toBe("NVDA");
    expect(situation.relevance.tier).toBe("OPPORTUNITY");
    expect(situation.area).toBe("OPPORTUNITY");
    expect(situation.isSimulated).toBe(false);

    // CAUSE — Scenario C discipline: momentum-only evidence never fakes a catalyst.
    expect(situation.cause?.classification).toBe("CAUSE_UNKNOWN");

    // THESIS — a real, non-trivial setup clears the early-setup gate.
    expect(situation.thesis?.state).toBe("EARLY_SETUP");

    // PERSONAL RELEVANCE — BROADER_OPPORTUNITY, never hidden, without the
    // user ever adding NVDA to their watchlist.
    expect(situation.personalRelevance?.relevanceClass).toBe("BROADER_OPPORTUNITY");
    expect(situation.personalRelevance?.isHeld).toBe(false);
    expect(situation.personalRelevance?.isWatchlisted).toBe(false);

    // DECISION GUIDANCE.
    expect(situation.decisionGuidance).not.toBeUndefined();
    expect(situation.decisionGuidance?.action).not.toBe("NO_ACTION");

    // PERSISTENCE + HISTORY.
    expect(result.persisted).toBe(true);
    expect(await repository.listSituations("user-a")).toHaveLength(1);
    expect(result.historyEvents.length).toBeGreaterThan(0);

    // EVIDENCE VIEW — same builder every other RadarSituationRecord uses,
    // source-agnostic by construction.
    const view = buildEvidenceView(situation);
    expect(view.causeClassification).toBe("CAUSE_UNKNOWN");
    expect(view.thesisState).toBe("EARLY_SETUP");

    // NOTIFICATION — a brand-new EARLY_SETUP is not itself notification-worthy
    // (matches the existing allowlist — see radar-notifications/detector.test.ts).
    expect(detectRadarTransitions(null, situation)).toEqual([]);

    // OUTCOME EVALUATION — accepts a discovery-origin thesis with no special-casing.
    const outcome = evaluateOutcome({
      radarSituationId: situation.radarSituationId,
      symbol: situation.primarySymbol!,
      expectedDirection: situation.direction,
      horizon: situation.thesis!.horizon,
      anchorAt: situation.thesis!.sinceAt,
      setupQualityBand: situation.decisionGuidance?.setupQuality.band ?? null,
      causeClassification: situation.cause?.classification ?? null,
      closes: [
        { date: "2026-08-10", price: 120 },
        { date: "2026-08-11", price: 122 },
      ],
      invalidatedAt: null,
      now: RADAR_FIXTURE_EVALUATED_AT,
    });
    expect(outcome.status).toBe("PENDING"); // insufficient real closes yet, honestly reported
  });

  it("does NOT materialize a merely-WATCHING (non-qualifying) global candidate for a user with no relationship to it", async () => {
    const repository = createInMemoryRadarRepository();
    const weak = buildDiscoveryCandidate({
      symbol: "WEAK",
      filter: { qualifies: false, reasonCodes: [] },
    });

    const result = await runRadarEngine({
      userId: "user-a",
      context: emptyContext(),
      wavjorSignals: [],
      holdings: [],
      watchlistSymbols: [],
      evaluatedAt: RADAR_FIXTURE_EVALUATED_AT,
      repository,
      discoveryCandidates: [weak],
    });

    expect(result.situations).toEqual([]);
  });

  it("identity is stable across rescans — a re-run with the same discovery candidate evolves the SAME situation, never a duplicate", async () => {
    const repository = createInMemoryRadarRepository();
    const nvda = buildDiscoveryCandidate({ symbol: "NVDA" });

    const first = await runRadarEngine({
      userId: "user-a",
      context: emptyContext(),
      wavjorSignals: [],
      holdings: [],
      watchlistSymbols: [],
      evaluatedAt: RADAR_FIXTURE_EVALUATED_AT,
      repository,
      discoveryCandidates: [nvda],
    });

    const second = await runRadarEngine({
      userId: "user-a",
      context: emptyContext(),
      wavjorSignals: [],
      holdings: [],
      watchlistSymbols: [],
      evaluatedAt: "2026-08-10T13:00:00.000Z",
      repository,
      discoveryCandidates: [
        buildDiscoveryCandidate({
          symbol: "NVDA",
          enrichment: { momentumPercent: 14, momentumWindowTradingDays: 20, reasonCodes: [] },
        }),
      ],
    });

    expect(second.situations[0].radarSituationId).toBe(first.situations[0].radarSituationId);
    expect((await repository.listSituations("user-a")).length).toBe(1);
  });
});

describe("discovery-bridge — Scenario B: BTC concentration + a bullish global discovery", () => {
  it("a held, dangerously-concentrated symbol that ALSO appears as a global discovery merges into ONE situation, stays OWNED (never OPPORTUNITY), and resolves REVIEW_RISK regardless of the bullish global read", async () => {
    const repository = createInMemoryRadarRepository();

    // The user's own portfolio-driven Fusion situation for BTC (real market move).
    const portfolioSituation = buildRadarFusedSituation({
      id: "fus:asset_move:asset:BTC:movement:5D",
      subjectKey: "asset:BTC:movement:5D",
      primaryEntity: "BTC",
      affectedAssets: ["BTC"],
      direction: "POSITIVE",
    });

    // The SAME real symbol, ALSO surfaced by the Global Scanner as a bullish discovery.
    const btcDiscovery = buildDiscoveryCandidate({
      symbol: "BTC",
      cheapPulse: { ...buildDiscoveryCandidate().cheapPulse, symbol: "BTC", changePercent: 9 },
    });

    const result = await runRadarEngine({
      userId: "user-b",
      context: { ...emptyContext(), fusedSituations: [portfolioSituation] },
      wavjorSignals: [],
      holdings: [{ symbol: "BTC", weightPercent: 42 }], // dangerous concentration
      watchlistSymbols: [],
      evaluatedAt: RADAR_FIXTURE_EVALUATED_AT,
      repository,
      discoveryCandidates: [btcDiscovery],
    });

    // GLOBAL_PERSONAL_DEDUP — exactly ONE situation, not two.
    expect(result.situations).toHaveLength(1);
    const situation = result.situations[0];
    expect(situation.primarySymbol).toBe("BTC");

    // Personal truth wins over the global "opportunity" read.
    expect(situation.relevance.tier).toBe("OWNED");
    expect(situation.personalRelevance?.isHeld).toBe(true);
    expect(situation.personalRelevance?.portfolioWeightPercent).toBe(42);
    expect(situation.personalRelevance?.relevanceClass).toBe("DIRECTLY_AFFECTS_YOU");

    // Global truth and personal action stay separate: a bullish discovery on
    // a dangerously concentrated holding still means REVIEW_RISK.
    expect(situation.decisionGuidance?.action).toBe("REVIEW_RISK");
  });
});

describe("discovery-bridge — Dashboard rendering readiness (Phase N/O/P/Q completion)", () => {
  it("a discovery-origin BROADER_OPPORTUNITY situation reaches NOTABLE attention and renders as a real Wavjor Radar card, with no special-casing anywhere in the presentation layer", async () => {
    const repository = createInMemoryRadarRepository();
    const nvda = buildDiscoveryCandidate({
      symbol: "NVDA",
      cheapPulse: { ...buildDiscoveryCandidate().cheapPulse, symbol: "NVDA", changePercent: 9 },
    });

    const result = await runRadarEngine({
      userId: "user-a",
      context: emptyContext(),
      wavjorSignals: [],
      holdings: [],
      watchlistSymbols: [],
      evaluatedAt: RADAR_FIXTURE_EVALUATED_AT,
      repository,
      discoveryCandidates: [nvda],
    });
    const situation = result.situations[0];

    // The EXACT same presentation.ts function every portfolio/watchlist-
    // origin Radar situation goes through — nothing here is aware this
    // situation came from the Global Scanner.
    const attention = classifyRadarAttention(situation);
    expect(["CRITICAL", "ATTENTION", "NOTABLE"]).toContain(attention);

    const backgroundItem = radarToBackgroundItem(situation);
    expect(backgroundItem.relevanceClass).toBe("BROADER_OPPORTUNITY");
    expect(backgroundItem.thesisState).toBe("EARLY_SETUP");
    expect(backgroundItem.causeClassification).toBe("CAUSE_UNKNOWN");

    // Wavjor Radar's own candidate builder — the same one page.tsx feeds
    // from `getBackgroundIntelligenceAction()`'s `radarHighlights` bucket.
    const [candidate] = buildRadarCandidates({
      backgroundRadarItems: [backgroundItem],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(candidate.symbol).toBe("NVDA");
    expect(candidate.thesisLabel).toBe("Early setup");
    expect(candidate.causeLabel).toBe("No verified cause found");
  });
});
