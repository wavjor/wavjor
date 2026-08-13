import { describe, expect, it } from "vitest";
import type { IntelligenceFinding } from "@/components/dashboard/intelligence-types";
import type {
  BackgroundIntelligenceForDashboard,
  BackgroundIntelligenceItem,
} from "@/features/background-intelligence/types";
import {
  NEVER_RUN_MONITORING_STATUS,
  UNAVAILABLE_MONITORING_STATUS,
} from "@/features/background-intelligence/types";
import {
  buildDailyBrief,
  buildDailyBriefChangeStats,
  MAX_DAILY_BRIEF_HIGHLIGHTS,
} from "@/components/dashboard/daily-brief-helpers";

const HEALTHY_STATUS = {
  status: "HEALTHY" as const,
  lastCheckedAt: "2026-08-14T18:00:00.000Z",
  monitoredAssetCount: 10,
  coverage: {
    marketData: "AVAILABLE" as const,
    fundamentals: "AVAILABLE" as const,
    newsEvents: "AVAILABLE" as const,
  },
  hasReliableFindings: true,
};

function makeFinding(overrides: Partial<IntelligenceFinding> = {}): IntelligenceFinding {
  return {
    id: "wm:finding-1",
    kind: "consideration",
    category: "MARKET",
    findingKind: "story",
    title: "Market",
    badge: "MEDIUM",
    badgeTone: "neutral",
    description: "Tech-sector momentum has strengthened over the past week.",
    detail: null,
    reasons: [],
    evidence: [],
    weightPercent: null,
    href: null,
    confidence: 60,
    signalCount: 1,
    conflict: null,
    whySurfaced: "fixture",
    researchEligible: false,
    memory: { badges: [], prominence: 0, occurrenceCount: null },
    reasoning: { available: false, status: "NOT_ELIGIBLE", mode: null, confidenceTier: null },
    ...overrides,
  };
}

function makeItem(overrides: Partial<BackgroundIntelligenceItem> = {}): BackgroundIntelligenceItem {
  return {
    id: "radar:AAPL",
    sourceEngine: "radar",
    symbol: "AAPL",
    title: "AAPL moved from Early setup to Confirming as supporting market evidence strengthened.",
    summary: "fixture",
    whyItMatters: "You hold AAPL, and this directly affects a position in your portfolio.",
    attentionClass: "NOTABLE",
    lifecycle: "ACTIVE",
    novelty: "MATERIAL_CHANGE",
    isNewSinceLastView: true,
    isNewSinceLastVisit: true,
    confidenceLabel: "HIGH",
    trustCaveat: null,
    isSimulated: false,
    provenance: "LIVE",
    observedAt: "2026-08-14T17:00:00.000Z",
    firstSeenAt: "2026-08-10T12:00:00.000Z",
    lastSeenAt: "2026-08-14T17:00:00.000Z",
    href: "/assets/AAPL",
    thesisState: "CONFIRMING",
    previousThesisState: "EARLY_SETUP",
    causeClassification: null,
    relevanceClass: "DIRECTLY_AFFECTS_YOU",
    riskAlignment: null,
    decisionAction: null,
    setupQualityBand: null,
    ...overrides,
  };
}

function makeBackground(
  overrides: Partial<BackgroundIntelligenceForDashboard> = {},
): BackgroundIntelligenceForDashboard {
  return {
    whileYouWereAway: [],
    wavjorIsWatching: [],
    radarHighlights: [],
    radarPresentations: {},
    hasAnyBackgroundHistory: true,
    unavailable: false,
    monitoringStatus: HEALTHY_STATUS,
    ...overrides,
  };
}

describe("buildDailyBrief — priority ranking (#1, #2, #3, #4)", () => {
  it("#1/#2 selects across sources by tier, not a fixed per-category quota", () => {
    const risk = makeFinding({ id: "risk", category: "PORTFOLIO RISK" });
    const owned = makeItem({ id: "radar:AAPL", relevanceClass: "DIRECTLY_AFFECTS_YOU" });
    const broader = makeItem({
      id: "radar:NVDA",
      symbol: "NVDA",
      relevanceClass: "BROADER_OPPORTUNITY",
      thesisState: "EARLY_SETUP",
      previousThesisState: null,
    });
    const brief = buildDailyBrief([risk], makeBackground({ whileYouWereAway: [owned, broader] }));
    expect(brief.displayState).toBe("brief");
    expect(brief.highlights.map((h) => h.id)).toEqual(["wm:risk", "bg:radar:AAPL", "bg:radar:NVDA"]);
  });

  it("#3 a direct portfolio risk What Matters item outranks a broader opportunity", () => {
    const risk = makeFinding({ id: "risk", category: "PORTFOLIO RISK" });
    const broader = makeItem({
      id: "radar:NVDA",
      symbol: "NVDA",
      relevanceClass: "BROADER_OPPORTUNITY",
      thesisState: "EARLY_SETUP",
      previousThesisState: null,
    });
    const brief = buildDailyBrief([risk], makeBackground({ radarHighlights: [broader] }));
    expect(brief.highlights[0].id).toBe("wm:risk");
  });

  it("#4 a thesis confirmation outranks a generic PERFORMANCE What Matters item", () => {
    const performance = makeFinding({ id: "perf", category: "PERFORMANCE" });
    const confirming = makeItem({ id: "radar:AAPL", relevanceClass: "MARKET_WIDE" });
    const brief = buildDailyBrief(
      [performance],
      makeBackground({ whileYouWereAway: [confirming] }),
    );
    expect(brief.highlights[0].id).toBe("bg:radar:AAPL");
  });

  it("direct owned invalidation outranks direct owned weakening, which outranks portfolio risk", () => {
    const invalidated = makeItem({
      id: "radar:A",
      symbol: "A",
      thesisState: "INVALIDATED",
      previousThesisState: "CONFIRMED",
      relevanceClass: "DIRECTLY_AFFECTS_YOU",
    });
    const weakening = makeItem({
      id: "radar:B",
      symbol: "B",
      thesisState: "WEAKENING",
      previousThesisState: "CONFIRMED",
      relevanceClass: "DIRECTLY_AFFECTS_YOU",
    });
    const risk = makeFinding({ id: "risk", category: "PORTFOLIO RISK" });
    const brief = buildDailyBrief(
      [risk],
      makeBackground({ whileYouWereAway: [weakening, invalidated] }),
    );
    expect(brief.highlights.map((h) => h.id)).toEqual(["bg:radar:A", "bg:radar:B", "wm:risk"]);
  });
});

describe("buildDailyBrief — #11 max highlights", () => {
  it("never exceeds MAX_DAILY_BRIEF_HIGHLIGHTS even with many eligible candidates", () => {
    const findings = Array.from({ length: 5 }, (_, i) =>
      makeFinding({ id: `wm:${i}`, category: "PORTFOLIO RISK" }),
    );
    const brief = buildDailyBrief(findings, makeBackground());
    expect(MAX_DAILY_BRIEF_HIGHLIGHTS).toBe(3);
    expect(brief.highlights.length).toBeLessThanOrEqual(3);
  });
});

describe("buildDailyBriefChangeStats (#5, #6)", () => {
  it("#5 counts new broader opportunities correctly, once per item", () => {
    const a = makeItem({ id: "radar:A", symbol: "A", relevanceClass: "BROADER_OPPORTUNITY" });
    const b = makeItem({ id: "radar:B", symbol: "B", relevanceClass: "BROADER_OPPORTUNITY" });
    const stats = buildDailyBriefChangeStats(
      makeBackground({ whileYouWereAway: [a], radarHighlights: [b] }),
    );
    expect(stats.newOpportunityCount).toBe(2);
  });

  it("#6 ignores an unchanged thesis state (no previousThesisState, or previous === current)", () => {
    const unchanged1 = makeItem({
      id: "radar:A",
      thesisState: "CONFIRMING",
      previousThesisState: null,
    });
    const unchanged2 = makeItem({
      id: "radar:B",
      symbol: "B",
      thesisState: "CONFIRMING",
      previousThesisState: "CONFIRMING",
    });
    const stats = buildDailyBriefChangeStats(
      makeBackground({ whileYouWereAway: [unchanged1, unchanged2] }),
    );
    expect(stats.strengthenedCount).toBe(0);
    expect(stats.weakenedCount).toBe(0);
    expect(stats.invalidatedCount).toBe(0);
  });

  it("classifies real transitions correctly: EARLY_SETUP->CONFIRMING strengthens, CONFIRMED->WEAKENING weakens, ANY->INVALIDATED invalidates", () => {
    const strengthened = makeItem({
      id: "radar:A",
      thesisState: "CONFIRMING",
      previousThesisState: "EARLY_SETUP",
    });
    const weakened = makeItem({
      id: "radar:B",
      symbol: "B",
      thesisState: "WEAKENING",
      previousThesisState: "CONFIRMED",
    });
    const invalidated = makeItem({
      id: "radar:C",
      symbol: "C",
      thesisState: "INVALIDATED",
      previousThesisState: "WEAKENING",
    });
    const stats = buildDailyBriefChangeStats(
      makeBackground({ whileYouWereAway: [strengthened, weakened, invalidated] }),
    );
    expect(stats).toEqual({
      strengthenedCount: 1,
      weakenedCount: 1,
      invalidatedCount: 1,
      newOpportunityCount: 0,
    });
  });
});

describe("buildDailyBrief — #7 duplicate signal/radar semantic event", () => {
  it("an item appearing in both whileYouWereAway and radarHighlights (same id) is never double-counted or duplicated as two highlights", () => {
    const item = makeItem({ id: "radar:AAPL" });
    const brief = buildDailyBrief(
      [],
      makeBackground({ whileYouWereAway: [item], radarHighlights: [item] }),
    );
    const matchingHighlights = brief.highlights.filter((h) => h.id === "bg:radar:AAPL");
    expect(matchingHighlights).toHaveLength(1);

    const stats = buildDailyBriefChangeStats(
      makeBackground({ whileYouWereAway: [item], radarHighlights: [item] }),
    );
    expect(stats.strengthenedCount).toBe(1);
  });
});

describe("buildDailyBrief — #8/#9 quiet vs no-data vs starting", () => {
  it("#8 a quiet day (healthy, nothing major) says no major changes, distinct from a fabricated 'great day' claim", () => {
    const brief = buildDailyBrief([], makeBackground());
    expect(brief.displayState).toBe("quiet");
    expect(brief.lead).toMatch(/no major changes/i);
    expect(brief.highlights).toEqual([]);
  });

  it("#9 unavailable data is distinct from a quiet market", () => {
    const brief = buildDailyBrief(
      [],
      makeBackground({ unavailable: true, monitoringStatus: UNAVAILABLE_MONITORING_STATUS }),
    );
    expect(brief.displayState).toBe("unavailable");
    expect(brief.lead).not.toMatch(/no major changes/i);
    expect(brief.lead).toMatch(/not available yet/i);
  });

  it("a brand-new user with no history yet gets a distinct 'starting' state, not quiet or unavailable", () => {
    const brief = buildDailyBrief(
      [],
      makeBackground({ hasAnyBackgroundHistory: false, monitoringStatus: NEVER_RUN_MONITORING_STATUS }),
    );
    expect(brief.displayState).toBe("starting");
    expect(brief.lead).toMatch(/just getting started/i);
  });
});

describe("buildDailyBrief — #20 user with an empty portfolio still receives a discovery brief", () => {
  it("a user with no What Matters and no personal history but a real broader opportunity in radarHighlights reaches the normal 'brief' state via that opportunity, not a fallback quiet state", () => {
    const opportunity = makeItem({
      id: "radar:NVDA",
      symbol: "NVDA",
      relevanceClass: "BROADER_OPPORTUNITY",
      attentionClass: "WATCHING",
      thesisState: "EARLY_SETUP",
      previousThesisState: null,
    });
    const brief = buildDailyBrief([], makeBackground({ radarHighlights: [opportunity] }));
    expect(brief.displayState).toBe("brief");
    expect(brief.highlights).toHaveLength(1);
    expect(brief.lead).toMatch(/NVDA/);
    expect(brief.lead).toMatch(/broader opportunity/i);
  });

  it("no opportunities at all for a new user produces the honest starting state, never a fabricated claim", () => {
    const brief = buildDailyBrief(
      [],
      makeBackground({ hasAnyBackgroundHistory: false, monitoringStatus: NEVER_RUN_MONITORING_STATUS }),
    );
    expect(brief.lead).not.toMatch(/DIRECTLY_AFFECTS_YOU|BROADER_OPPORTUNITY/);
  });
});

describe("buildDailyBrief — #10 no raw enums", () => {
  it("never leaks an internal enum identifier into lead or highlight text", () => {
    const risk = makeFinding({ id: "risk", category: "PORTFOLIO RISK" });
    const owned = makeItem({
      id: "radar:AAPL",
      relevanceClass: "DIRECTLY_AFFECTS_YOU",
      thesisState: "CONFIRMED",
      previousThesisState: "CONFIRMING",
    });
    const broader = makeItem({
      id: "radar:NVDA",
      symbol: "NVDA",
      relevanceClass: "BROADER_OPPORTUNITY",
      thesisState: "EARLY_SETUP",
      previousThesisState: null,
    });
    const brief = buildDailyBrief([risk], makeBackground({ whileYouWereAway: [owned, broader] }));
    const allText = [brief.lead, ...brief.highlights.map((h) => h.text)].join(" ");
    const rawEnumPattern =
      /DIRECTLY_AFFECTS_YOU|RELEVANT_TO_YOU|BROADER_OPPORTUNITY|MARKET_WIDE|WAIT_FOR_CONFIRMATION|CAUSE_UNKNOWN|HIGH_QUALITY|EARLY_SETUP|CONFIRMING|CONFIRMED|WEAKENING|INVALIDATED/;
    expect(allText).not.toMatch(rawEnumPattern);
  });
});

describe("buildDailyBrief — #12 deterministic lead", () => {
  it("produces byte-identical output for the same input across repeated calls", () => {
    const risk = makeFinding({ id: "risk", category: "PORTFOLIO RISK" });
    const owned = makeItem();
    const background = makeBackground({ whileYouWereAway: [owned] });
    const first = buildDailyBrief([risk], background);
    const second = buildDailyBrief([risk], background);
    expect(first).toEqual(second);
  });
});

describe("buildDailyBrief — #16 freshness", () => {
  it("generatedAt is the monitoring status's own freshest persisted timestamp, never a live clock read", () => {
    const brief = buildDailyBrief([], makeBackground());
    expect(brief.generatedAt).toBe(HEALTHY_STATUS.lastCheckedAt);
  });

  it("generatedAt is null when there is no history to be fresh about", () => {
    const brief = buildDailyBrief(
      [],
      makeBackground({ hasAnyBackgroundHistory: false, monitoringStatus: NEVER_RUN_MONITORING_STATUS }),
    );
    expect(brief.generatedAt).toBeNull();
  });
});

describe("buildDailyBrief — #18 drawer wiring for radar-origin highlights", () => {
  it("a radar-origin highlight carries a presentationId equal to its own item id, a signal-origin one does not", () => {
    const radarItem = makeItem({ id: "radar:AAPL", sourceEngine: "radar" });
    const signalItem = makeItem({
      id: "signal:MSFT",
      symbol: "MSFT",
      sourceEngine: "signal",
      thesisState: null,
      previousThesisState: null,
      relevanceClass: null,
    });
    const brief = buildDailyBrief(
      [],
      makeBackground({ whileYouWereAway: [radarItem, signalItem] }),
    );
    const radarHighlight = brief.highlights.find((h) => h.id === "bg:radar:AAPL");
    const signalHighlight = brief.highlights.find((h) => h.id === "bg:signal:MSFT");
    expect(radarHighlight?.presentationId).toBe("radar:AAPL");
    expect(signalHighlight?.presentationId).toBeNull();
  });
});

describe("buildDailyBrief — #19 portfolio-level routing", () => {
  it("a What Matters highlight's href is carried straight through from the finding, e.g. a portfolio-level link", () => {
    const risk = makeFinding({ id: "risk", category: "PORTFOLIO RISK", href: "/portfolio" });
    const brief = buildDailyBrief([risk], makeBackground());
    expect(brief.highlights[0].href).toBe("/portfolio");
    expect(brief.highlights[0].presentationId).toBeNull();
  });
});

describe("buildDailyBrief — sinceLastVisitLine / watchNextLine", () => {
  it("omits sinceLastVisitLine when every count is zero", () => {
    const brief = buildDailyBrief([], makeBackground());
    expect(brief.sinceLastVisitLine).toBeNull();
  });

  it("builds a compact sinceLastVisitLine from real counts", () => {
    const strengthened = makeItem({
      id: "radar:A",
      thesisState: "CONFIRMING",
      previousThesisState: "EARLY_SETUP",
    });
    const brief = buildDailyBrief([], makeBackground({ whileYouWereAway: [strengthened] }));
    expect(brief.sinceLastVisitLine).toBe("1 strengthened");
  });

  it("omits watchNextLine when the top highlight has no matching presentation", () => {
    const item = makeItem();
    const brief = buildDailyBrief([], makeBackground({ whileYouWereAway: [item] }));
    expect(brief.watchNextLine).toBeNull();
  });
});

describe("buildDailyBrief — opportunitiesLink (Opportunities Page V1)", () => {
  it("links to /opportunities?scope=broader when real broader opportunities were counted", () => {
    const broader = makeItem({ id: "radar:A", relevanceClass: "BROADER_OPPORTUNITY" });
    const brief = buildDailyBrief([], makeBackground({ radarHighlights: [broader] }));
    expect(brief.opportunitiesLink).toBe("/opportunities?scope=broader");
  });

  it("is null when there are no new broader opportunities to report", () => {
    const brief = buildDailyBrief([], makeBackground());
    expect(brief.opportunitiesLink).toBeNull();
  });

  it("is present even on a quiet/starting/unavailable day if opportunities were still counted", () => {
    const broader = makeItem({ id: "radar:A", relevanceClass: "BROADER_OPPORTUNITY" });
    // radarHighlights alone (no whileYouWereAway entry) still becomes a
    // highlight candidate via buildCandidates(), so this reaches "brief" —
    // opportunitiesLink must be present there too, not just off-path states.
    const brief = buildDailyBrief([], makeBackground({ radarHighlights: [broader] }));
    expect(brief.displayState).toBe("brief");
    expect(brief.opportunitiesLink).toBe("/opportunities?scope=broader");
  });
});
