import { describe, expect, it } from "vitest";
import {
  buildMonitoringRows,
  dedupeByAlertName,
  dedupeByStructuredThreshold,
  dedupeMonitoringRules,
  MAX_DISPLAYED_MONITORING_ROWS,
} from "@/components/dashboard/wavjor-watching-helpers";
import type { AlertRule } from "@/lib/mock-alerts-data";
import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";

function buildRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return {
    id: "rule-1",
    category: "portfolio-risk",
    targetLabel: "BTC",
    metricLabel: "One holding represents a significant portion of your portfolio.",
    notificationMethod: "push",
    enabled: true,
    lastTriggered: null,
    triggeredToday: true,
    isAiGenerated: true,
    createdAt: "2026-08-02T21:04:41.674Z",
    symbol: "BTC",
    alertType: null,
    targetValue: null,
    alertName: "personal-intelligence:single-holding:BTC",
    conditionMet: false,
    ...overrides,
  };
}

describe("dedupeByAlertName", () => {
  it("collapses real production duplicates (same alertName, different id) into one row, keeping the most recently created", () => {
    const older = buildRule({ id: "rule-older", createdAt: "2026-08-02T21:04:41.674Z" });
    const newer = buildRule({ id: "rule-newer", createdAt: "2026-08-02T21:05:25.681Z" });
    const result = dedupeByAlertName([older, newer]);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("rule-newer");
  });

  it("never collapses two rows that both have alertName: null (e.g. distinct user-created price alerts) — each is its own identity", () => {
    const priceAlertA = buildRule({
      id: "price-a",
      alertName: null,
      isAiGenerated: false,
      category: "price",
      symbol: "NVDA",
    });
    const priceAlertB = buildRule({
      id: "price-b",
      alertName: null,
      isAiGenerated: false,
      category: "price",
      symbol: "AMZN",
    });
    const result = dedupeByAlertName([priceAlertA, priceAlertB]);

    expect(result).toHaveLength(2);
  });

  it("distinct alertNames are never collapsed with each other", () => {
    const rules = [
      buildRule({ id: "a", alertName: "personal-intelligence:single-holding:BTC" }),
      buildRule({ id: "b", alertName: "personal-intelligence:diversification" }),
      buildRule({ id: "c", alertName: "personal-intelligence:concentration:Crypto" }),
    ];
    const result = dedupeByAlertName(rules);

    expect(result).toHaveLength(3);
  });

  it("the real production shape: 3 duplicate BTC rows collapse to exactly 1", () => {
    const rules = [
      buildRule({ id: "3be335ff", createdAt: "2026-08-02T21:04:41.674Z" }),
      buildRule({ id: "0600a131", createdAt: "2026-08-02T21:05:04.303Z" }),
      buildRule({ id: "3fd64497", createdAt: "2026-08-02T21:05:25.681Z" }),
    ];
    const result = dedupeByAlertName(rules);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("3fd64497");
  });

  it("an empty list is safe", () => {
    expect(dedupeByAlertName([])).toEqual([]);
  });

  it("a single rule with no duplicates passes through unchanged", () => {
    const rule = buildRule();
    expect(dedupeByAlertName([rule])).toEqual([rule]);
  });
});

function buildStructuredRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return {
    id: "rule-1",
    category: "price",
    targetLabel: "BTC",
    metricLabel: "Price above $100,000",
    notificationMethod: "push",
    enabled: true,
    lastTriggered: null,
    triggeredToday: false,
    isAiGenerated: false,
    createdAt: "2026-08-02T21:04:41.674Z",
    symbol: "BTC",
    alertType: "price_above",
    targetValue: 100000,
    alertName: null,
    conditionMet: false,
    ...overrides,
  };
}

describe("dedupeByStructuredThreshold", () => {
  it("collapses exact-duplicate structured price rules (same symbol/alertType/targetValue), keeping the most recently created", () => {
    const older = buildStructuredRule({ id: "older", createdAt: "2026-08-02T21:04:41.674Z" });
    const newer = buildStructuredRule({ id: "newer", createdAt: "2026-08-02T21:05:25.681Z" });
    const result = dedupeByStructuredThreshold([older, newer]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("newer");
  });

  it("never collapses genuinely distinct thresholds on the same symbol (BTC above $70k vs BTC below $55k)", () => {
    const above = buildStructuredRule({
      id: "above",
      alertType: "price_above",
      targetValue: 70000,
    });
    const below = buildStructuredRule({
      id: "below",
      alertType: "price_below",
      targetValue: 55000,
    });
    const result = dedupeByStructuredThreshold([above, below]);
    expect(result).toHaveLength(2);
  });

  it("never collapses two different exact target values even when both are tiny/odd (0.01 vs 0.001)", () => {
    const a = buildStructuredRule({
      id: "a",
      alertType: "percent_change",
      targetValue: 0.01,
    });
    const b = buildStructuredRule({
      id: "b",
      alertType: "percent_change",
      targetValue: 0.001,
    });
    const result = dedupeByStructuredThreshold([a, b]);
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.targetValue)).toEqual([0.01, 0.001]);
  });

  it("preserves a tiny/odd real threshold's exact value — never rounds, clamps, or rewrites it", () => {
    const tiny = buildStructuredRule({ id: "tiny", targetValue: 0.001 });
    const result = dedupeByStructuredThreshold([tiny]);
    expect(result[0].targetValue).toBe(0.001);
  });

  it("leaves unstructured rows (missing symbol/alertType/targetValue) untouched and in original order", () => {
    const structured = buildStructuredRule({ id: "s" });
    const unstructured = buildStructuredRule({
      id: "u",
      symbol: null,
      alertType: null,
      targetValue: null,
      category: "portfolio-risk",
    });
    const result = dedupeByStructuredThreshold([unstructured, structured]);
    expect(result.map((r) => r.id)).toEqual(["u", "s"]);
  });
});

describe("dedupeMonitoringRules", () => {
  it("composes both dedup passes: an alertName duplicate AND a structured duplicate both collapse", () => {
    const aiOlder = buildRule({ id: "ai-older", createdAt: "2026-08-02T21:04:41.674Z" });
    const aiNewer = buildRule({ id: "ai-newer", createdAt: "2026-08-02T21:05:25.681Z" });
    const priceOlder = buildStructuredRule({
      id: "price-older",
      createdAt: "2026-08-02T20:00:00.000Z",
    });
    const priceNewer = buildStructuredRule({
      id: "price-newer",
      createdAt: "2026-08-02T21:00:00.000Z",
    });

    const result = dedupeMonitoringRules([aiOlder, aiNewer, priceOlder, priceNewer]);
    expect(result.map((r) => r.id).sort()).toEqual(["ai-newer", "price-newer"].sort());
  });
});

function buildBackgroundWatchingItem(
  overrides: Partial<BackgroundIntelligenceItem> = {},
): BackgroundIntelligenceItem {
  return {
    id: "signal:AAPL:concentration:do-not-display",
    sourceEngine: "signal",
    symbol: "AAPL",
    title: "AAPL: steady outlook",
    summary: "No strength signal — Wavjor's current consideration: monitor.",
    whyItMatters: "You hold AAPL, and Wavjor's outlook on it just changed.",
    attentionClass: "WATCHING",
    lifecycle: "ACTIVE",
    novelty: "UNCHANGED",
    isNewSinceLastView: false,
    isNewSinceLastVisit: false,
    confidenceLabel: "MODERATE",
    trustCaveat: null,
    isSimulated: false,
    provenance: "LIVE",
    observedAt: "2026-08-11T20:00:00.000Z",
    firstSeenAt: "2026-08-01T12:00:00.000Z",
    lastSeenAt: "2026-08-11T20:00:00.000Z",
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

describe("buildMonitoringRows", () => {
  it("maps an alert rule row correctly from real fields", () => {
    const rule = buildStructuredRule({ targetLabel: "BTC", metricLabel: "Price above $100,000" });
    const result = buildMonitoringRows({ alertRules: [rule], backgroundWatchingItems: [] });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      entity: "BTC",
      label: "Price above $100,000",
      statusLabel: "Active",
      source: "alert-rule",
      href: null,
    });
  });

  it("shows 'Triggered today' rather than an alarming word, only when the rule genuinely triggered", () => {
    const rule = buildStructuredRule({ triggeredToday: true });
    const result = buildMonitoringRows({ alertRules: [rule], backgroundWatchingItems: [] });
    expect(result.rows[0].statusLabel).toBe("Triggered today");
    expect(result.rows[0].statusLabel).not.toMatch(/critical|urgent|warning/i);
  });

  it("never uses alarming status language for a plain active rule or background item", () => {
    const rule = buildStructuredRule({ triggeredToday: false });
    const item = buildBackgroundWatchingItem();
    const result = buildMonitoringRows({ alertRules: [rule], backgroundWatchingItems: [item] });
    for (const row of result.rows) {
      expect(row.statusLabel).not.toMatch(/critical|urgent|warning/i);
    }
  });

  it("maps a WATCHING-tier background item row correctly from real fields", () => {
    const item = buildBackgroundWatchingItem({ symbol: "AAPL", sourceEngine: "signal" });
    const result = buildMonitoringRows({ alertRules: [], backgroundWatchingItems: [item] });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      entity: "AAPL",
      statusLabel: "Watching",
      source: "background-intelligence",
      href: "/assets/AAPL",
    });
  });

  it("drops a background row when its real symbol matches an already-included alert row's entity", () => {
    const rule = buildStructuredRule({ targetLabel: "BTC", symbol: "BTC" });
    const item = buildBackgroundWatchingItem({ symbol: "BTC" });
    const result = buildMonitoringRows({ alertRules: [rule], backgroundWatchingItems: [item] });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].source).toBe("alert-rule");
    expect(result.totalMonitoredCount).toBe(1);
  });

  it("keeps a background row whose symbol does not match any alert rule", () => {
    const rule = buildStructuredRule({ targetLabel: "BTC", symbol: "BTC" });
    const item = buildBackgroundWatchingItem({ symbol: "AAPL" });
    const result = buildMonitoringRows({ alertRules: [rule], backgroundWatchingItems: [item] });
    expect(result.rows).toHaveLength(2);
  });

  it("filters out disabled alert rules before building rows", () => {
    const disabled = buildStructuredRule({ enabled: false });
    const result = buildMonitoringRows({ alertRules: [disabled], backgroundWatchingItems: [] });
    expect(result.rows).toEqual([]);
    expect(result.totalMonitoredCount).toBe(0);
  });

  it("reports a truthful totalMonitoredCount independent of the display cap", () => {
    const rules = Array.from({ length: 10 }, (_, index) =>
      buildStructuredRule({ id: `r${index}`, symbol: `SYM${index}`, targetLabel: `SYM${index}` }),
    );
    const result = buildMonitoringRows({ alertRules: rules, backgroundWatchingItems: [] });
    expect(result.totalMonitoredCount).toBe(10);
    expect(result.rows).toHaveLength(MAX_DISPLAYED_MONITORING_ROWS);
    expect(result.rows.length).toBeLessThan(result.totalMonitoredCount);
  });

  it("never pads or fabricates rows for an empty input — the truthful empty state", () => {
    const result = buildMonitoringRows({ alertRules: [], backgroundWatchingItems: [] });
    expect(result.rows).toEqual([]);
    expect(result.totalMonitoredCount).toBe(0);
  });

  it("never exposes a raw internal id as display text", () => {
    const rule = buildStructuredRule({ id: "rule-do-not-display-8f31" });
    const item = buildBackgroundWatchingItem({ id: "signal-do-not-display-9c22" });
    const result = buildMonitoringRows({ alertRules: [rule], backgroundWatchingItems: [item] });
    for (const row of result.rows) {
      const displayed = `${row.entity} ${row.label} ${row.statusLabel}`;
      expect(displayed).not.toContain(rule.id);
      expect(displayed).not.toContain(item.id);
    }
  });

  it("orders deterministically: alert rows before background rows, stable across repeated calls", () => {
    const rule = buildStructuredRule({ id: "r1", symbol: "BTC", targetLabel: "BTC" });
    const item = buildBackgroundWatchingItem({ id: "sig1", symbol: "AAPL" });
    const once = buildMonitoringRows({ alertRules: [rule], backgroundWatchingItems: [item] });
    const again = buildMonitoringRows({ alertRules: [rule], backgroundWatchingItems: [item] });
    expect(once.rows.map((r) => r.id)).toEqual(["alert:r1", "background:sig1"]);
    expect(once.rows.map((r) => r.id)).toEqual(again.rows.map((r) => r.id));
  });

  it("Final Production Wiring Phase — a discovery-origin (never held/watchlisted) WATCHING item renders identically to any other Radar-origin item, no special-casing", () => {
    const discoveryItem = buildBackgroundWatchingItem({
      id: "radar:global:us-stock:NVDA",
      sourceEngine: "radar",
      symbol: "NVDA",
      href: "/assets/NVDA",
      thesisState: "EARLY_SETUP",
      relevanceClass: "BROADER_OPPORTUNITY",
    });
    const result = buildMonitoringRows({
      alertRules: [],
      backgroundWatchingItems: [discoveryItem],
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      entity: "NVDA",
      label: "Market activity monitoring",
      statusLabel: "Watching",
      source: "background-intelligence",
      href: "/assets/NVDA",
    });
  });

  it("Radar Intelligence Presentation V2 Phase 24 — a real watchNext presentation replaces the generic label with the actual conditions Wavjor is watching for", () => {
    const item = buildBackgroundWatchingItem({
      id: "radar:global:us-stock:NVDA",
      sourceEngine: "radar",
      symbol: "NVDA",
    });
    const result = buildMonitoringRows({
      alertRules: [],
      backgroundWatchingItems: [item],
      presentations: {
        [item.id]: {
          id: item.id,
          symbol: "NVDA",
          thesisState: null,
          thesisLabel: null,
          previousThesisState: null,
          thesisTransitionLabel: null,
          whatHappened: "fixture",
          whyOnRadar: "fixture",
          cause: null,
          personalRelevance: null,
          decisionGuidance: null,
          setupQuality: null,
          actionConfidence: null,
          confirmationConditions: [],
          invalidationConditions: [],
          watchNext: ["momentum continuation", "relative-strength confirmation"],
          evidenceSummary: [],
          contradictions: [],
          observedAt: "2026-08-11T20:00:00.000Z",
          freshness: "FRESH",
          freshnessLabel: "Fresh",
          assetHref: "/assets/NVDA",
          humanAction: null,
          humanActionSource: null,
          thesisHealth: null,
          recentTransition: null,
          lastEvaluatedAt: null,
          actionFreshness: null,
          regimeAlignment: "REGIME_UNKNOWN",
          regimeAlignmentLabel: "Broader market trend unavailable",
        },
      },
    });
    expect(result.rows[0].label).toBe(
      "Watching whether momentum continuation and relative-strength confirmation continue to confirm the setup.",
    );
    expect(result.rows[0].label).not.toBe("Market activity monitoring");
  });
});
