import { describe, expect, it } from "vitest";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";
import type { RankedFinding } from "@/features/intelligence-engine/brain/types";
import type {
  IntelligenceSignal,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";
import {
  BRAIN_OPPORTUNITY_CONFIDENCE_FLOOR,
  buildRadarCandidates,
  MAX_RADAR_ITEMS,
} from "@/components/dashboard/wavjor-radar-helpers";

function makeBackgroundItem(
  overrides: Partial<BackgroundIntelligenceItem> = {},
): BackgroundIntelligenceItem {
  return {
    id: "radar:situation:8f31-do-not-display",
    sourceEngine: "radar",
    symbol: "MSFT",
    title: "MSFT: positive development",
    summary: "Sector momentum improving.",
    whyItMatters: "MSFT is on your watchlist, and this is a change in it.",
    attentionClass: "NOTABLE",
    lifecycle: "ACTIVE",
    novelty: "MATERIAL_CHANGE",
    isNewSinceLastView: true,
    isNewSinceLastVisit: true,
    confidenceLabel: "HIGH",
    trustCaveat: null,
    isSimulated: false,
    provenance: "LIVE",
    observedAt: "2026-08-11T22:48:00.000Z",
    firstSeenAt: "2026-08-10T12:00:00.000Z",
    lastSeenAt: "2026-08-11T22:48:00.000Z",
    href: "/assets/MSFT",
    thesisState: null,
    previousThesisState: null,
    causeClassification: null,
    relevanceClass: null,
    riskAlignment: null,
    decisionAction: null,
    setupQualityBand: null,
    ...overrides,
  };
}

/** Builds a real emerging-opportunity signal + its story-derived RankedFinding together, so a test can wire both the entry AND its resolvable signal into a context in one call. */
function buildOpportunityEntry(
  symbol: string,
  overrides: { confidence?: number; importance?: number; suppressed?: boolean } = {},
): { entry: RankedFinding; signal: IntelligenceSignal } {
  const signal = buildSignal({
    evaluator: "emerging-opportunity",
    direction: "positive",
    entity: { type: "watchlist-asset", symbol, label: symbol },
    confidence: overrides.confidence ?? 80,
  });
  const [story] = storiesFromSignals([signal]);
  const entry: RankedFinding = {
    id: story.id,
    kind: "story",
    finding: story,
    importance: overrides.importance ?? story.priority,
    suppressed: overrides.suppressed ?? false,
  };
  return { entry, signal };
}

function contextWithRanked(
  ranked: RankedFinding[],
  signals: IntelligenceSignal[],
): WavjorIntelligenceContext {
  return {
    stories: [],
    signals,
    generatedAt: new Date().toISOString(),
    brain: {
      compoundFindings: [],
      conflictFindings: [],
      ranked,
      evidenceGraph: { nodes: [], edges: [] },
      reasoningRequests: [],
      researchRequests: [],
      decisions: [],
      hypothesesByFinding: {},
      nextConsideration: null,
      relevanceAdjustments: [],
    },
  };
}

describe("buildRadarCandidates", () => {
  it("returns [] (calm empty state) when no candidates qualify", () => {
    const result = buildRadarCandidates({
      backgroundRadarItems: [],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(result).toEqual([]);
  });

  it("renders exactly 1 item for 1 qualifying candidate — never padded", () => {
    const result = buildRadarCandidates({
      backgroundRadarItems: [makeBackgroundItem()],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(result).toHaveLength(1);
  });

  it("renders exactly 2 items for 2 qualifying candidates", () => {
    const result = buildRadarCandidates({
      backgroundRadarItems: [
        makeBackgroundItem({ id: "a", symbol: "MSFT" }),
        makeBackgroundItem({ id: "b", symbol: "NVDA", attentionClass: "WATCHING" }),
      ],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(result).toHaveLength(2);
  });

  it("caps at MAX_RADAR_ITEMS (2) when 3+ candidates qualify, keeping the highest-ranked", () => {
    const result = buildRadarCandidates({
      backgroundRadarItems: [
        makeBackgroundItem({ id: "a", symbol: "AAA", attentionClass: "NOTABLE" }),
        makeBackgroundItem({ id: "b", symbol: "BBB", attentionClass: "NOTABLE" }),
        makeBackgroundItem({ id: "c", symbol: "CCC", attentionClass: "WATCHING" }),
      ],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(result).toHaveLength(MAX_RADAR_ITEMS);
    expect(result.map((c) => c.symbol)).toEqual(["AAA", "BBB"]);
  });

  it("surfaces a Brain OPPORTUNITY finding when its anchor signal is resolvable, and drops it once excluded (What Matters overlap)", () => {
    const { entry, signal } = buildOpportunityEntry("AAPL");
    const context = contextWithRanked([entry], [signal]);

    const included = buildRadarCandidates({
      backgroundRadarItems: [],
      context,
      excludeFindingIds: new Set(),
    });
    expect(included).toHaveLength(1);
    expect(included[0].source).toBe("brain-opportunity");
    expect(included[0].symbol).toBe("AAPL");

    const excluded = buildRadarCandidates({
      backgroundRadarItems: [],
      context,
      excludeFindingIds: new Set([entry.id]),
    });
    expect(excluded).toEqual([]);
  });

  it("never revives a suppressed Brain finding", () => {
    const { entry, signal } = buildOpportunityEntry("AAPL", { suppressed: true });
    const result = buildRadarCandidates({
      backgroundRadarItems: [],
      context: contextWithRanked([entry], [signal]),
      excludeFindingIds: new Set(),
    });
    expect(result).toEqual([]);
  });

  it("drops a low-confidence Brain finding below BRAIN_OPPORTUNITY_CONFIDENCE_FLOOR", () => {
    const { entry, signal } = buildOpportunityEntry("AAPL", {
      confidence: BRAIN_OPPORTUNITY_CONFIDENCE_FLOOR - 1,
    });
    const result = buildRadarCandidates({
      backgroundRadarItems: [],
      context: contextWithRanked([entry], [signal]),
      excludeFindingIds: new Set(),
    });
    expect(result).toEqual([]);
  });

  it("ignores a non-OPPORTUNITY Brain finding (e.g. concentration risk) even when highly ranked", () => {
    const signal = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      confidence: 90,
    });
    const [story] = storiesFromSignals([signal]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 95,
      suppressed: false,
    };
    const result = buildRadarCandidates({
      backgroundRadarItems: [],
      context: contextWithRanked([entry], [signal]),
      excludeFindingIds: new Set(),
    });
    expect(result).toEqual([]);
  });

  it("prefers the higher-ranked of two candidates sharing the same symbol (not redundant with each other)", () => {
    const weaker = makeBackgroundItem({ id: "weak", symbol: "AAPL", attentionClass: "WATCHING" });
    const stronger = makeBackgroundItem({
      id: "strong",
      symbol: "AAPL",
      attentionClass: "NOTABLE",
    });
    const result = buildRadarCandidates({
      backgroundRadarItems: [weaker, stronger],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("radar:strong");
  });

  it("orders deterministically across repeated calls with identical input", () => {
    const a = makeBackgroundItem({ id: "a", symbol: "AAA", attentionClass: "NOTABLE" });
    const b = makeBackgroundItem({ id: "b", symbol: "BBB", attentionClass: "NOTABLE" });
    const resultOnce = buildRadarCandidates({
      backgroundRadarItems: [a, b],
      context: null,
      excludeFindingIds: new Set(),
    });
    const resultAgain = buildRadarCandidates({
      backgroundRadarItems: [a, b],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(resultOnce.map((c) => c.id)).toEqual(resultAgain.map((c) => c.id));
  });

  it("never exposes a raw internal id as display text", () => {
    const item = makeBackgroundItem({ id: "radar:situation:do-not-display-8f31" });
    const result = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
    });
    const displayed = [
      result[0].headline,
      result[0].relevanceReason,
      result[0].significanceLabel,
      result[0].confidenceLabel ?? "",
      result[0].ctaLabel,
    ].join(" ");
    expect(displayed).not.toContain(item.id);
  });

  it("never emits buy/sell/recommendation language in any display field", () => {
    const backgroundResult = buildRadarCandidates({
      backgroundRadarItems: [makeBackgroundItem()],
      context: null,
      excludeFindingIds: new Set(),
    });
    const { entry, signal } = buildOpportunityEntry("AAPL");
    const brainResult = buildRadarCandidates({
      backgroundRadarItems: [],
      context: contextWithRanked([entry], [signal]),
      excludeFindingIds: new Set(),
    });

    const forbidden = /\b(buy|sell|strong buy|strong sell|entry opportunity|invest now)\b/i;
    for (const candidate of [...backgroundResult, ...brainResult]) {
      const displayed = `${candidate.headline} ${candidate.relevanceReason} ${candidate.ctaLabel}`;
      expect(displayed).not.toMatch(forbidden);
    }
  });
});

describe("buildRadarCandidates — Market Intelligence V2 Phase 11 badges", () => {
  it("surfaces thesis/cause/action labels and the risk-mismatch note for a radar-origin candidate", () => {
    const item = makeBackgroundItem({
      thesisState: "CONFIRMING",
      causeClassification: "LIKELY_DRIVER",
      decisionAction: "INVESTIGATE",
      riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
    });
    const [candidate] = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(candidate.thesisLabel).toBe("Confirming");
    expect(candidate.causeLabel).toBe("Likely driver");
    expect(candidate.actionLabel).toBe("Investigate");
    expect(candidate.ctaLabel).toBe("Investigate");
    expect(candidate.riskMismatchLabel).toBe("Not aligned with your risk profile");
  });

  it("never fabricates a risk-mismatch note for an ALIGNED or UNKNOWN situation", () => {
    const item = makeBackgroundItem({ riskAlignment: "ALIGNED" });
    const [candidate] = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(candidate.riskMismatchLabel).toBeNull();
  });

  it("degrades to null badges and the default CTA when Phase 4/5/6 layers never ran", () => {
    const item = makeBackgroundItem();
    const [candidate] = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(candidate.thesisLabel).toBeNull();
    expect(candidate.causeLabel).toBeNull();
    expect(candidate.riskMismatchLabel).toBeNull();
    expect(candidate.ctaLabel).toBe("Worth watching");
  });

  it("a brain-opportunity candidate always has null Phase 4/5/6 badges (no Radar lineage)", () => {
    const { entry, signal } = buildOpportunityEntry("AAPL");
    const [candidate] = buildRadarCandidates({
      backgroundRadarItems: [],
      context: contextWithRanked([entry], [signal]),
      excludeFindingIds: new Set(),
    });
    expect(candidate.thesisLabel).toBeNull();
    expect(candidate.causeLabel).toBeNull();
    expect(candidate.riskMismatchLabel).toBeNull();
  });
});

describe("buildRadarCandidates — Radar Intelligence Presentation V2 presentationId", () => {
  it("a radar-origin candidate's presentationId is the underlying item id (the radarPresentations lookup key)", () => {
    const item = makeBackgroundItem({ id: "radar:asset_move:asset:NVDA:movement:5D" });
    const [candidate] = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(candidate.presentationId).toBe("radar:asset_move:asset:NVDA:movement:5D");
  });

  it("a brain-opportunity candidate always has a null presentationId (no RadarSituationRecord to build one from)", () => {
    const { entry, signal } = buildOpportunityEntry("AAPL");
    const [candidate] = buildRadarCandidates({
      backgroundRadarItems: [],
      context: contextWithRanked([entry], [signal]),
      excludeFindingIds: new Set(),
    });
    expect(candidate.presentationId).toBeNull();
  });
});

describe("buildRadarCandidates — Action-First UX V1 Phase 8 low-value suppression", () => {
  function withHumanAction(overrides: {
    action: string;
    ownershipContext: "owned" | "unowned";
    urgency: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  }) {
    return {
      action: overrides.action,
      label: "fixture",
      tone: "neutral",
      reason: "fixture",
      supportingReasons: [],
      cautionReasons: [],
      watchNext: [],
      whatWouldChange: [],
      confidenceLabel: "Low confidence",
      confidencePercent: 30,
      urgency: overrides.urgency,
      urgencyLabel: "fixture",
      ownershipContext: overrides.ownershipContext,
      isCriticalOverride: false,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;
  }

  it("suppresses an unowned WAIT, low-urgency, no-transition candidate from the Dashboard", () => {
    const item = makeBackgroundItem({ id: "radar:low-value" });
    const presentations = {
      "radar:low-value": {
        humanAction: withHumanAction({ action: "WAIT", ownershipContext: "unowned", urgency: "LOW" }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
    };
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
      presentations,
    });
    expect(candidates).toHaveLength(0);
  });

  it("keeps an owned candidate even if the action is WAIT and urgency is LOW", () => {
    const item = makeBackgroundItem({ id: "radar:owned-wait" });
    const presentations = {
      "radar:owned-wait": {
        humanAction: withHumanAction({ action: "WAIT", ownershipContext: "owned", urgency: "LOW" }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
    };
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
      presentations,
    });
    expect(candidates).toHaveLength(1);
  });

  it("keeps a candidate whose action is upgraded beyond WAIT", () => {
    const item = makeBackgroundItem({ id: "radar:upgraded" });
    const presentations = {
      "radar:upgraded": {
        humanAction: withHumanAction({ action: "CONSIDER_BUYING", ownershipContext: "unowned", urgency: "LOW" }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
    };
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
      presentations,
    });
    expect(candidates).toHaveLength(1);
  });

  it("keeps a candidate with MEDIUM+ urgency even if unowned and WAIT", () => {
    const item = makeBackgroundItem({ id: "radar:urgent-wait" });
    const presentations = {
      "radar:urgent-wait": {
        humanAction: withHumanAction({ action: "WAIT", ownershipContext: "unowned", urgency: "MEDIUM" }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
    };
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
      presentations,
    });
    expect(candidates).toHaveLength(1);
  });

  it("keeps a candidate with a real thesis-state transition even if unowned, WAIT, low urgency", () => {
    const item = makeBackgroundItem({
      id: "radar:transitioned",
      thesisState: "CONFIRMING",
      previousThesisState: "EARLY_SETUP",
    });
    const presentations = {
      "radar:transitioned": {
        humanAction: withHumanAction({ action: "WAIT", ownershipContext: "unowned", urgency: "LOW" }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
    };
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
      presentations,
    });
    expect(candidates).toHaveLength(1);
  });

  it("never suppresses anything when presentations is omitted (fail-open, exact pre-existing behavior)", () => {
    const item = makeBackgroundItem({ id: "radar:no-context" });
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
    });
    expect(candidates).toHaveLength(1);
  });

  it("never suppresses a candidate whose presentation has no humanAction yet (fail-open on missing data)", () => {
    const item = makeBackgroundItem({ id: "radar:no-human-action" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const presentations = { "radar:no-human-action": { humanAction: null } as any };
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [item],
      context: null,
      excludeFindingIds: new Set(),
      presentations,
    });
    expect(candidates).toHaveLength(1);
  });

  it("suppression never affects a brain-opportunity candidate (no radarPresentations lineage at all)", () => {
    const { entry, signal } = buildOpportunityEntry("AAPL");
    const presentations = {};
    const candidates = buildRadarCandidates({
      backgroundRadarItems: [],
      context: contextWithRanked([entry], [signal]),
      excludeFindingIds: new Set(),
      presentations,
    });
    expect(candidates).toHaveLength(1);
  });
});
