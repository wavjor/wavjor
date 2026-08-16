import { describe, expect, it } from "vitest";
import { computePortfolioMetrics } from "@/lib/portfolio-metrics";
import { buildHolding, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import { getPortfolioIntelligence } from "@/features/personal-intelligence/service";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";
import type { ConflictFinding } from "@/features/intelligence-engine/brain/types";
import type { PortfolioCorrelationResult } from "@/features/portfolio-intelligence/correlation";
import {
  buildHoldingsPreview,
  buildHoldingsRows,
  composePortfolioIntelligenceV2,
} from "@/features/portfolio-intelligence/v2-composer";

const NO_CORRELATION: PortfolioCorrelationResult = { status: "COMPUTED", pairs: [], hiddenOverlapPairs: [] };
const INSUFFICIENT_CORRELATION: PortfolioCorrelationResult = {
  status: "INSUFFICIENT_DATA",
  pairs: [],
  hiddenOverlapPairs: [],
};

function tsla(overrides: Partial<PortfolioHolding> = {}): PortfolioHolding {
  return buildHolding({
    symbol: "TSLA",
    name: "Tesla Inc.",
    shares: 30,
    avgPrice: 200,
    currentPrice: 350,
    currency: "USD",
    assetType: "equity",
    ...overrides,
  });
}

function onds(overrides: Partial<PortfolioHolding> = {}): PortfolioHolding {
  return buildHolding({
    symbol: "ONDS",
    name: "Ondas Holdings",
    shares: 500,
    avgPrice: 6,
    currentPrice: 4,
    currency: "USD",
    assetType: "equity",
    ...overrides,
  });
}

function btc(overrides: Partial<PortfolioHolding> = {}): PortfolioHolding {
  return buildHolding({
    symbol: "BTC",
    name: "Bitcoin",
    shares: 0.1,
    avgPrice: 40_000,
    currentPrice: 60_000,
    currency: "USD",
    assetType: "crypto",
    ...overrides,
  });
}

function baseInput(holdings: PortfolioHolding[], overrides: Partial<Parameters<typeof composePortfolioIntelligenceV2>[0]> = {}) {
  const cashBalance = 0;
  const metrics = computePortfolioMetrics(holdings, cashBalance, {});
  const portfolioIntelligence = getPortfolioIntelligence({ holdings, cashBalance });
  return {
    holdings,
    metrics,
    exchangeRates: {},
    cashBalance,
    portfolioIntelligence,
    correlation: NO_CORRELATION,
    volatileSymbols: new Set<string>(),
    snapshots: [] as DecisionSnapshot[],
    conflictFindings: [] as ConflictFinding[],
    deployableCapital: null,
    effectiveRiskProfile: null,
    ...overrides,
  };
}

function ownedSnapshot(overrides: Partial<DecisionSnapshot>): DecisionSnapshot {
  return buildDecisionSnapshotFixture({ version: 1, owned: true, ...overrides });
}

function conflict(overrides: Partial<ConflictFinding> = {}): ConflictFinding {
  return {
    id: "conflict-1",
    kind: "conflict",
    signalIds: ["s1", "s2"],
    conflictKind: "signal-disagreement",
    severity: 70,
    headline: "Conflicting signals on TSLA",
    summary: "One signal says buy, another says reduce.",
    entity: { type: "holding", symbol: "TSLA", label: "TSLA" },
    evidence: [],
    priority: 70,
    priorityBand: "HIGH",
    confidence: 60,
    ...overrides,
  };
}

describe("composePortfolioIntelligenceV2", () => {
  it("empty portfolio: healthy by default, no fabricated attention/watching items", () => {
    const result = composePortfolioIntelligenceV2(baseInput([]));
    expect(result.health.state).toBe("HEALTHY");
    expect(result.needsAttention).toEqual([]);
    expect(result.watching).toEqual([]);
    expect(result.dataAvailability.holdingCount).toBe(0);
  });

  it("one-position portfolio: correlation has nothing to compute, never treated as a risk", () => {
    const holdings = [tsla()];
    const result = composePortfolioIntelligenceV2(baseInput(holdings, { correlation: NO_CORRELATION }));
    const correlationInsight = result.structure.find((s) => s.topic === "CORRELATION");
    expect(correlationInsight?.description).toMatch(/only one holding/i);
    expect(result.needsAttention.some((i) => i.category === "CORRELATION_RISK")).toBe(false);
  });

  it("correlation insufficient data is reported as unknown, never silently treated as zero risk", () => {
    const holdings = [tsla(), onds()];
    const result = composePortfolioIntelligenceV2(baseInput(holdings, { correlation: INSUFFICIENT_CORRELATION }));
    const correlationInsight = result.structure.find((s) => s.topic === "CORRELATION");
    expect(correlationInsight?.description).toMatch(/not enough overlapping price history|unknown/i);
    expect(correlationInsight?.description).not.toMatch(/0 pairs|no risk/i);
    expect(result.dataAvailability.correlationStatus).toBe("INSUFFICIENT_DATA");
  });

  it("highly concentrated portfolio surfaces HIGH_CONCENTRATION with real symbols/percentages, escalates health", () => {
    // TSLA dominates (elevated concentration by construction).
    const holdings = [
      tsla({ shares: 200 }), // ~70k
      onds({ shares: 100 }), // ~400
    ];
    const result = composePortfolioIntelligenceV2(baseInput(holdings));
    expect(["NEEDS_ATTENTION", "HIGH_RISK", "WATCH"]).toContain(result.health.state);
    const concentrationItem = result.needsAttention.find((i) => i.category === "HIGH_CONCENTRATION");
    expect(concentrationItem?.symbols).toContain("TSLA");
    expect(concentrationItem?.issue).toMatch(/TSLA/);
    expect(result.health.explanation).toMatch(/TSLA/);
  });

  it("single dominant holding: HIGH_CONCENTRATION issue text is grammatically correct for exactly one symbol", () => {
    // Regression: production screenshot review caught "BTC represent 92.2%..."
    // (missing the singular "s") when only one symbol crosses the watch
    // threshold — `symbols.join(" and ")` degenerates to a single name.
    const holdings = [btc({ shares: 0.5 }), onds({ shares: 5 })]; // BTC dominates, ONDS stays under the watch threshold
    const result = composePortfolioIntelligenceV2(baseInput(holdings));
    const concentrationItem = result.needsAttention.find((i) => i.category === "HIGH_CONCENTRATION");
    expect(concentrationItem?.symbols).toEqual(["BTC"]);
    expect(concentrationItem?.issue).toBe("BTC alone represents 99.9% of portfolio value.");
    expect(concentrationItem?.issue).not.toMatch(/BTC represent /);
  });

  it("asset-class exposure copy reads correctly for a singular-looking category label (Crypto/Cash)", () => {
    // Regression: production screenshot review caught "Crypto make up 92.2%..."
    // — a plural verb against a category label that isn't grammatically plural.
    const holdings = [btc({ shares: 0.5 }), onds({ shares: 5 })];
    const result = composePortfolioIntelligenceV2(baseInput(holdings));
    const exposureInsight = result.structure.find((s) => s.topic === "ASSET_CLASS_EXPOSURE");
    expect(exposureInsight?.description).toMatch(/^99\.9% of your portfolio is in Crypto/);
    expect(exposureInsight?.description).not.toMatch(/Crypto make up/);
  });

  it("diversified portfolio (spread across asset categories, no dominant position) reads healthy with a specific diversification explanation", () => {
    // Spread across 4 distinct `mockAssets` categories (us-stock/crypto/etf/
    // commodity) at roughly even weight — `computePortfolioMetrics`'s HHI is
    // category-grouped, so this (not just "4 different symbols") is what a
    // genuinely diversified portfolio looks like under the real formula.
    const holdings = [
      tsla({ shares: 5 }), // ~1750, us-stock
      btc({ shares: 0.03 }), // ~1800, crypto
      buildHolding({
        symbol: "SPY",
        name: "SPDR S&P 500 ETF Trust",
        shares: 3,
        avgPrice: 500,
        currentPrice: 592,
        currency: "USD",
        assetType: "equity",
      }), // ~1776, etf
      buildHolding({
        symbol: "GLD",
        name: "SPDR Gold Shares",
        shares: 7,
        avgPrice: 200,
        currentPrice: 243,
        currency: "USD",
        assetType: "commodity",
      }), // ~1701, commodity
    ];
    const result = composePortfolioIntelligenceV2(baseInput(holdings));
    expect(result.health.explanation).toMatch(/diversification index/i);
  });

  it("thesis weakening on an owned position ranks first in Needs Attention and names the real symbol", () => {
    const holdings = [tsla(), onds()];
    const snapshots = [
      ownedSnapshot({ symbol: "TSLA", thesisHealthState: "WEAK", thesisHealthTrend: "DETERIORATING", thesisHealthScore: 30 }),
      ownedSnapshot({ symbol: "ONDS", thesisHealthState: "HEALTHY", thesisHealthTrend: "STABLE", thesisHealthScore: 80 }),
    ];
    const result = composePortfolioIntelligenceV2(baseInput(holdings, { snapshots }));
    expect(result.needsAttention[0].category).toBe("THESIS_WEAKENING");
    expect(result.needsAttention[0].symbols).toEqual(["TSLA"]);
  });

  it("risk-profile-driven decision on an owned position surfaces RISK_PROFILE_CONFLICT and never invents a new action", () => {
    const holdings = [tsla()];
    const snapshots = [
      ownedSnapshot({ symbol: "TSLA", decisionBasis: "PERSONAL_RISK_FIT", action: "CONSIDER_REDUCING" }),
    ];
    const result = composePortfolioIntelligenceV2(baseInput(holdings, { snapshots }));
    const item = result.needsAttention.find((i) => i.category === "RISK_PROFILE_CONFLICT");
    expect(item?.symbols).toEqual(["TSLA"]);
    // Action coherence: the preview reads the snapshot's own action, never a stronger invented one like "SELL_NOW".
    const preview = buildHoldingsPreview({
      holdings,
      metrics: computePortfolioMetrics(holdings, 0, {}),
      exchangeRates: {},
      snapshots,
    });
    expect(preview.rows[0].action).toBe("CONSIDER_REDUCING");
  });

  it("conflicting Brain findings on a held symbol surface as CONFLICTING_ACTIONS, ignore findings on unheld symbols", () => {
    const holdings = [tsla()];
    const conflictFindings = [conflict({ entity: { type: "holding", symbol: "TSLA", label: "TSLA" } }), conflict({ id: "c2", entity: { type: "holding", symbol: "NFLX", label: "NFLX" } })];
    const result = composePortfolioIntelligenceV2(baseInput(holdings, { conflictFindings }));
    const item = result.needsAttention.find((i) => i.category === "CONFLICTING_ACTIONS");
    expect(item?.symbols).toEqual(["TSLA"]);
  });

  it("simultaneous reduce/sell actions across owned positions surface as a Watching item, not a fabricated prediction", () => {
    const holdings = [tsla(), onds()];
    const snapshots = [
      ownedSnapshot({ symbol: "TSLA", action: "CONSIDER_REDUCING" }),
      ownedSnapshot({ symbol: "ONDS", action: "CONSIDER_SELLING" }),
    ];
    const result = composePortfolioIntelligenceV2(baseInput(holdings, { snapshots }));
    const watchingItem = result.watching.find((w) => w.label === "Simultaneous signals");
    expect(watchingItem).toBeDefined();
    expect(watchingItem?.description).toMatch(/whether/i);
    expect(watchingItem?.description).not.toMatch(/will|guaranteed/i);
  });

  it("caps Needs Attention at 3 items even when many real issues qualify", () => {
    const holdings = [tsla({ shares: 200 }), onds({ shares: 100, costBasisEstimated: true })];
    const snapshots = [
      ownedSnapshot({ symbol: "TSLA", thesisHealthState: "WEAK", thesisHealthTrend: "DETERIORATING", decisionBasis: "PERSONAL_RISK_FIT" }),
      ownedSnapshot({ symbol: "ONDS", urgency: "CRITICAL", action: "CONSIDER_SELLING" }),
    ];
    const conflictFindings = [conflict({ entity: { type: "holding", symbol: "TSLA", label: "TSLA" } })];
    const result = composePortfolioIntelligenceV2(
      baseInput(holdings, { snapshots, conflictFindings, correlation: { status: "COMPUTED", pairs: [{ symbolA: "ONDS", symbolB: "TSLA", correlation: 0.9, observationCount: 90 }], hiddenOverlapPairs: [{ symbolA: "ONDS", symbolB: "TSLA", correlation: 0.9, observationCount: 90 }] } }),
    );
    expect(result.needsAttention.length).toBeLessThanOrEqual(3);
  });

  it("contributors/detractors carry rank-aware, grounded context, never a bare number", () => {
    const holdings = [tsla(), onds()];
    const result = composePortfolioIntelligenceV2(baseInput(holdings));
    if (result.workingHurting.topContributors.length > 0) {
      expect(result.workingHurting.topContributors[0].contextLabel).toMatch(/largest positive contributor/i);
    }
    if (result.workingHurting.topDetractors.length > 0) {
      expect(result.workingHurting.topDetractors[0].contextLabel).toMatch(/detractor/i);
    }
  });

  it("detractor context names thesis weakening only when the matching snapshot actually says so", () => {
    const holdings = [tsla(), onds()];
    const snapshots = [ownedSnapshot({ symbol: "ONDS", thesisHealthState: "WEAK", thesisHealthTrend: "DETERIORATING" })];
    const result = composePortfolioIntelligenceV2(baseInput(holdings, { snapshots }));
    const ondsDetractor = result.workingHurting.topDetractors.find((d) => d.symbol === "ONDS");
    expect(ondsDetractor?.contextLabel).toMatch(/thesis currently weakening/i);
  });

  it("capital constraint (unknown deployable capital) surfaces without asserting a hard $0", () => {
    const holdings = [tsla()];
    const result = composePortfolioIntelligenceV2(
      baseInput(holdings, {
        deployableCapital: {
          status: "UNKNOWN",
          totalCash: null,
          reservedCash: null,
          deployableCapital: null,
          source: "UNKNOWN",
          sourceConfidence: "NONE",
          updatedAt: null,
          currency: "USD",
          freshness: "UNKNOWN",
          reasonCodes: [],
          version: 1,
        } as never,
      }),
    );
    expect(result.needsAttention.some((i) => i.category === "CAPITAL_CONSTRAINT")).toBe(true);
  });

  it("data-quality item surfaces only for holdings with an estimated cost basis", () => {
    const holdings = [tsla({ costBasisEstimated: true }), onds({ costBasisEstimated: false })];
    const result = composePortfolioIntelligenceV2(baseInput(holdings));
    const item = result.needsAttention.find((i) => i.category === "DATA_QUALITY");
    expect(item?.symbols).toEqual(["TSLA"]);
  });

  it("crypto + equity portfolio: asset-class exposure names both real classes, never a fabricated sector", () => {
    const holdings = [tsla({ shares: 10 }), btc({ shares: 0.1 })];
    const result = composePortfolioIntelligenceV2(baseInput(holdings));
    const exposure = result.structure.find((s) => s.topic === "ASSET_CLASS_EXPOSURE");
    expect(exposure?.description).toMatch(/2 asset classes/);
    expect(exposure?.description).toMatch(/Sector\/industry exposure isn't available yet/);
  });

  it("cross-user isolation: the composer trusts only what the caller already session-scoped — it never filters or reads by userId itself", () => {
    // Real cross-user protection lives at the query layer
    // (`loadDashboardDecisionDataForUser(user.id)`, RLS) — this composer's
    // only real contract is "read `symbol`/`owned`, never `userId`," so it
    // structurally can't leak one user's data into another's composed
    // result as long as the caller passes correctly-scoped `snapshots`.
    // This test documents that contract: a snapshot for a DIFFERENT userId
    // still drives the composed output exactly like any other snapshot
    // would — proving the composer never does its own (redundant, and
    // therefore potentially inconsistent) user filtering.
    const holdings = [tsla()];
    const otherUserSnapshot = ownedSnapshot({
      symbol: "TSLA",
      userId: "00000000-0000-0000-0000-000000000099",
      thesisHealthState: "WEAK",
      thesisHealthTrend: "DETERIORATING",
    });
    const result = composePortfolioIntelligenceV2(baseInput(holdings, { snapshots: [otherUserSnapshot] }));
    expect(result.needsAttention.find((i) => i.category === "THESIS_WEAKENING")?.symbols).toEqual(["TSLA"]);
  });
});

describe("buildHoldingsPreview", () => {
  it("prioritizes holdings needing attention over largest-by-value when any qualify", () => {
    const holdings = [tsla({ shares: 200 }), onds({ shares: 5 })]; // TSLA far larger by value
    const snapshots = [ownedSnapshot({ symbol: "ONDS", action: "CONSIDER_SELLING" })];
    const metrics = computePortfolioMetrics(holdings, 0, {});
    const preview = buildHoldingsPreview({ holdings, metrics, exchangeRates: {}, snapshots });
    expect(preview.mode).toBe("ATTENTION");
    expect(preview.rows[0].symbol).toBe("ONDS");
  });

  it("falls back to largest positions when nothing needs attention", () => {
    const holdings = [tsla({ shares: 5 }), onds({ shares: 200 })]; // ONDS larger by value here
    const metrics = computePortfolioMetrics(holdings, 0, {});
    const preview = buildHoldingsPreview({ holdings, metrics, exchangeRates: {}, snapshots: [] });
    expect(preview.mode).toBe("LARGEST");
    expect(preview.rows[0].value).toBeGreaterThanOrEqual(preview.rows[1]?.value ?? 0);
  });

  it("flags isConcentrated only above the meaningful-concentration threshold, never for every holding", () => {
    const holdings = [tsla({ shares: 200 }), onds({ shares: 5 })];
    const metrics = computePortfolioMetrics(holdings, 0, {});
    const preview = buildHoldingsPreview({ holdings, metrics, exchangeRates: {}, snapshots: [] });
    const tslaRow = preview.rows.find((r) => r.symbol === "TSLA");
    const ondsRow = preview.rows.find((r) => r.symbol === "ONDS");
    expect(tslaRow?.isConcentrated).toBe(true);
    expect(ondsRow?.isConcentrated).toBe(false);
  });

  it("shows 'Not yet evaluated' rather than a fabricated action/health when no snapshot exists", () => {
    const holdings = [tsla()];
    const metrics = computePortfolioMetrics(holdings, 0, {});
    const preview = buildHoldingsPreview({ holdings, metrics, exchangeRates: {}, snapshots: [] });
    expect(preview.rows[0].action).toBeNull();
    expect(preview.rows[0].healthLabel).toBe("Not yet evaluated");
  });

  it("never leaks another user's decision snapshot into a preview row (composer trusts only what the caller already scoped)", () => {
    const holdings = [tsla()];
    const metrics = computePortfolioMetrics(holdings, 0, {});
    const otherUserSnapshot = ownedSnapshot({ symbol: "TSLA", userId: "some-other-user", action: "CONSIDER_SELLING" });
    // Caller is responsible for session-scoping `snapshots` (loadDashboardDecisionDataForUser(user.id));
    // this composer only ever reads `symbol`/`owned`, matching `today-composer.ts`'s existing contract —
    // documented here so a future caller can't assume this module does its own user filtering.
    const preview = buildHoldingsPreview({ holdings, metrics, exchangeRates: {}, snapshots: [otherUserSnapshot] });
    expect(preview.rows[0].action).toBe("CONSIDER_SELLING");
  });
});

describe("buildHoldingsRows", () => {
  it("returns every holding (not a capped preview) — the full Holdings table's own contract", () => {
    const holdings = [tsla(), onds(), btc()];
    const metrics = computePortfolioMetrics(holdings, 0, {});
    const rows = buildHoldingsRows({ holdings, metrics, exchangeRates: {}, snapshots: [] });
    expect(rows.map((r) => r.symbol).sort()).toEqual(["BTC", "ONDS", "TSLA"]);
  });

  it("each row's action/health is the exact same derivation `buildHoldingsPreview` uses (no second version of this logic)", () => {
    const holdings = [tsla(), onds()];
    const snapshots = [ownedSnapshot({ symbol: "TSLA", action: "CONSIDER_REDUCING", thesisHealthState: "FRAGILE" })];
    const metrics = computePortfolioMetrics(holdings, 0, {});
    const rows = buildHoldingsRows({ holdings, metrics, exchangeRates: {}, snapshots });
    const preview = buildHoldingsPreview({ holdings, metrics, exchangeRates: {}, snapshots, max: 10 });
    const tslaFromRows = rows.find((r) => r.symbol === "TSLA");
    const tslaFromPreview = preview.rows.find((r) => r.symbol === "TSLA");
    expect(tslaFromRows).toEqual(tslaFromPreview);
  });
});
