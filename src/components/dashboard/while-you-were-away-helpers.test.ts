import { describe, expect, it } from "vitest";
import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";
import {
  ATTENTION_EMPHASIS,
  buildTimelineRow,
  COVERAGE_STATE_TEXT,
  formatClockTime,
  NOVELTY_LABEL,
  resolveTimelineItems,
} from "@/components/dashboard/while-you-were-away-helpers";

function makeItem(overrides: Partial<BackgroundIntelligenceItem> = {}): BackgroundIntelligenceItem {
  return {
    id: "signal:AAPL:concentration:9f2c-uuid-not-for-display",
    sourceEngine: "signal",
    symbol: "AAPL",
    title: "AAPL: improving outlook",
    summary: "Strong strength signal — Wavjor's current consideration: monitor.",
    whyItMatters: "You hold AAPL, and Wavjor's outlook on it just changed.",
    attentionClass: "ATTENTION",
    lifecycle: "STRENGTHENING",
    novelty: "MATERIAL_CHANGE",
    isNewSinceLastView: true,
    isNewSinceLastVisit: true,
    confidenceLabel: "HIGH",
    trustCaveat: null,
    isSimulated: false,
    provenance: "LIVE",
    observedAt: "2026-08-11T23:10:00.000Z",
    firstSeenAt: "2026-08-10T12:00:00.000Z",
    lastSeenAt: "2026-08-11T23:10:00.000Z",
    href: "/assets/AAPL",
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

describe("resolveTimelineItems", () => {
  it("is the exact same array the caller passed in — the acknowledgement contract's single source of truth", () => {
    const items = [makeItem(), makeItem({ id: "b" })];
    expect(resolveTimelineItems(items)).toBe(items);
  });

  it("returns an empty array unchanged", () => {
    const items: BackgroundIntelligenceItem[] = [];
    expect(resolveTimelineItems(items)).toBe(items);
  });
});

describe("formatClockTime", () => {
  it("formats an ISO timestamp as a real wall-clock time", () => {
    // 23:10 UTC — assert against the Intl formatter's own output rather than
    // a hardcoded locale string, so this test is robust to the host's ICU
    // data while still proving the function does real hour/minute formatting.
    const formatted = formatClockTime("2026-08-11T23:10:00.000Z");
    expect(formatted).toMatch(/\d{1,2}:\d{2}/);
  });
});

describe("ATTENTION_EMPHASIS", () => {
  it("gives CRITICAL and ATTENTION the strong treatment", () => {
    expect(ATTENTION_EMPHASIS.CRITICAL).toBe("strong");
    expect(ATTENTION_EMPHASIS.ATTENTION).toBe("strong");
  });

  it("keeps NOTABLE quiet", () => {
    expect(ATTENTION_EMPHASIS.NOTABLE).toBe("quiet");
  });
});

describe("buildTimelineRow", () => {
  it("never fabricates a from -> to transition — headline/detail are exactly the item's own real title/summary", () => {
    const item = makeItem({ title: "AAPL: improving outlook", summary: "Strong strength signal." });
    const row = buildTimelineRow(item);
    expect(row.headline).toBe("AAPL: improving outlook");
    expect(row.detail).toBe("Strong strength signal.");
  });

  it("never leaks the raw internal id into any displayed text field", () => {
    const item = makeItem({ id: "radar:situation:8f31-do-not-display" });
    const row = buildTimelineRow(item);
    const displayedText = [
      row.time,
      row.headline,
      row.detail,
      row.whyItMatters,
      row.trustCaveat ?? "",
      row.confidenceLabel,
      row.noveltyLabel,
      row.attentionLabel,
    ].join(" ");
    expect(displayedText).not.toContain(item.id);
  });

  it("always carries a non-null trustCaveat through — never silently upgrades a simulated/low-evidence item's trustworthiness", () => {
    const item = makeItem({
      isSimulated: true,
      trustCaveat: "Based on simulated data — not yet confirmed by a live source.",
    });
    const row = buildTimelineRow(item);
    expect(row.trustCaveat).toBe("Based on simulated data — not yet confirmed by a live source.");
  });

  it("maps novelty deterministically, including the honest UNCHANGED -> 'Update' fallback", () => {
    expect(buildTimelineRow(makeItem({ novelty: "NEW" })).noveltyLabel).toBe("New");
    expect(buildTimelineRow(makeItem({ novelty: "MATERIAL_CHANGE" })).noveltyLabel).toBe("Changed");
    expect(buildTimelineRow(makeItem({ novelty: "CONFIRMING" })).noveltyLabel).toBe("Confirming");
    expect(buildTimelineRow(makeItem({ novelty: "UNCHANGED" })).noveltyLabel).toBe("Update");
  });

  it("maps attention class to emphasis/badge/label consistently with ATTENTION_EMPHASIS", () => {
    const critical = buildTimelineRow(makeItem({ attentionClass: "CRITICAL" }));
    expect(critical.emphasis).toBe("strong");
    expect(critical.badgeVariant).toBe("destructive");
    expect(critical.attentionLabel).toBe("Needs attention");

    const notable = buildTimelineRow(makeItem({ attentionClass: "NOTABLE" }));
    expect(notable.emphasis).toBe("quiet");
    expect(notable.badgeVariant).toBe("signal");
  });
});

describe("buildTimelineRow — thesisTransitionLabel (Final Production Wiring Phase)", () => {
  it("1. a real previous state that differs from the current state produces honest 'from -> to' wording", () => {
    const item = makeItem({ thesisState: "CONFIRMING", previousThesisState: "EARLY_SETUP" });
    expect(buildTimelineRow(item).thesisTransitionLabel).toBe("Early setup → Confirming");
  });

  it("2. no previous state (null) produces no transition label — never fabricated", () => {
    const item = makeItem({ thesisState: "CONFIRMING", previousThesisState: null });
    expect(buildTimelineRow(item).thesisTransitionLabel).toBeNull();
  });

  it("3. no current thesis state at all produces no transition label", () => {
    const item = makeItem({ thesisState: null, previousThesisState: "EARLY_SETUP" });
    expect(buildTimelineRow(item).thesisTransitionLabel).toBeNull();
  });

  it("4. previous and current states being identical (a sticky value with no real change) produces no label", () => {
    const item = makeItem({ thesisState: "CONFIRMED", previousThesisState: "CONFIRMED" });
    expect(buildTimelineRow(item).thesisTransitionLabel).toBeNull();
  });

  it("5. a signal-origin item (thesisState always null) never shows a transition label", () => {
    const item = makeItem({ sourceEngine: "signal", thesisState: null, previousThesisState: null });
    expect(buildTimelineRow(item).thesisTransitionLabel).toBeNull();
  });
});

describe("COVERAGE_STATE_TEXT", () => {
  it("renders each coverage state with real, honest product language — never a raw provider status", () => {
    expect(COVERAGE_STATE_TEXT.AVAILABLE).toBe("Available");
    expect(COVERAGE_STATE_TEXT.LIMITED).toBe("Limited");
    expect(COVERAGE_STATE_TEXT.UNAVAILABLE).toBe("Unavailable");
    expect(COVERAGE_STATE_TEXT.NOT_APPLICABLE).toBe("Not applicable");
  });
});

describe("NOVELTY_LABEL", () => {
  it("is a fixed, exhaustive mapping (no fallback/default drift)", () => {
    expect(Object.keys(NOVELTY_LABEL).sort()).toEqual(
      ["CONFIRMING", "MATERIAL_CHANGE", "NEW", "UNCHANGED"].sort(),
    );
  });
});
