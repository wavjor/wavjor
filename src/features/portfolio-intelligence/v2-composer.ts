import { convertHoldingValueToUsd, type PortfolioMetrics } from "@/lib/portfolio-metrics";
import type { PortfolioHolding, PortfolioAssetType } from "@/lib/mock-portfolio-data";
import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";
import type { ConflictFinding } from "@/features/intelligence-engine/brain/types";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";
import type { PortfolioIntelligence } from "@/features/personal-intelligence/types";
import type { PortfolioCorrelationResult } from "@/features/portfolio-intelligence/correlation";
import { computeAssetClassExposure } from "@/features/portfolio-intelligence/exposure";
import { computePortfolioRiskModel, type PortfolioRiskBand } from "@/features/portfolio-intelligence/risk-model";
import { computePositionContributions } from "@/features/portfolio-intelligence/contribution";
import type {
  AttentionCategory,
  AttentionItem,
  HoldingsPreviewRow,
  HoldingsPreviewSelection,
  PortfolioHealth,
  PortfolioHealthState,
  PortfolioIntelligenceV2,
  StructureInsight,
  WatchingItem,
  WorkingHurting,
} from "@/features/portfolio-intelligence/v2-types";

/**
 * WAVJOR — Dashboard Portfolio Summary + Portfolio Intelligence V2.
 *
 * Pure, zero-I/O composition layer, same discipline as
 * `components/dashboard/today-composer.ts`: every number/label here is
 * derived from real, already-computed inputs the caller (`dashboard/page.tsx`)
 * fetches once — this module never calls a provider, never re-runs the
 * Human Action Engine, and never re-implements a Portfolio Intelligence V1
 * module's own math. It DOES call three of those V1 modules directly
 * (`computeAssetClassExposure`/`computePortfolioRiskModel`/
 * `computePositionContributions`) — that is "wiring an existing capability
 * into the UI," the V1 report's own stated next step, never a duplicate
 * engine. `computePortfolioCorrelation` is the one exception: it needs real
 * per-holding historical price history (I/O), so the caller computes it
 * once and passes the result in, exactly like `contribution.ts` already
 * expects.
 *
 * Action Coherence: every `action`/`HumanAction` surfaced here is read
 * verbatim from a real `DecisionSnapshot` — this module never invents an
 * action the Human Action Engine didn't already decide.
 *
 * Correlation Safety: `correlation.status === "INSUFFICIENT_DATA"` is always
 * reported as exactly that — never silently treated as "zero risk."
 */

/** Mirrors `personal-intelligence/service.ts`'s own concentration thresholds so "meaningfully concentrated" means the same thing on every Dashboard surface. */
const SINGLE_HOLDING_RISK_THRESHOLD = 30;
const SINGLE_HOLDING_WATCH_THRESHOLD = 25;
const HIGH_CASH_UTILIZATION_FLOOR_PERCENT = 5;

const ASSET_TYPE_LABEL: Record<PortfolioAssetType, string> = {
  equity: "Equities",
  crypto: "Crypto",
  commodity: "Commodities",
  cash: "Cash",
};

export type PortfolioIntelligenceV2Input = {
  holdings: PortfolioHolding[];
  metrics: PortfolioMetrics;
  exchangeRates: Record<string, number>;
  cashBalance: number;
  portfolioIntelligence: PortfolioIntelligence;
  /** Real, already-computed correlation over actual historical price history — see module doc comment. */
  correlation: PortfolioCorrelationResult;
  /** Symbols with an active `historical-volatility` Intelligence Engine signal — read, never recomputed (mirrors `risk-model.ts`'s own contract). */
  volatileSymbols: Set<string>;
  /** Every `DecisionSnapshot` this user has (owned and unowned) — this module filters to `owned` itself, same contract as `today-composer.ts`. */
  snapshots: DecisionSnapshot[];
  /** Brain conflict findings for this run — this module filters to the ones anchored on a held symbol. */
  conflictFindings: ConflictFinding[];
  deployableCapital: DeployableCapitalContext | null;
  effectiveRiskProfile: string | null;
};

function weightPercentFor(holding: PortfolioHolding, exchangeRates: Record<string, number>, totalBalance: number) {
  if (totalBalance <= 0) return 0;
  const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, exchangeRates);
  return (usdValue / totalBalance) * 100;
}

function ownedSnapshotsBySymbol(snapshots: DecisionSnapshot[]): Map<string, DecisionSnapshot> {
  const map = new Map<string, DecisionSnapshot>();
  for (const snapshot of snapshots) {
    if (snapshot.owned) map.set(snapshot.symbol.toUpperCase(), snapshot);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Portfolio Health
// ---------------------------------------------------------------------------

const HEALTH_STATE_FROM_BAND: Record<PortfolioRiskBand, PortfolioHealthState> = {
  LOW: "HEALTHY",
  MODERATE: "WATCH",
  ELEVATED: "NEEDS_ATTENTION",
  HIGH: "HIGH_RISK",
};

const HEALTH_STATE_RANK: Record<PortfolioHealthState, number> = {
  HEALTHY: 0,
  WATCH: 1,
  NEEDS_ATTENTION: 2,
  HIGH_RISK: 3,
};

function escalate(state: PortfolioHealthState): PortfolioHealthState {
  const order: PortfolioHealthState[] = ["HEALTHY", "WATCH", "NEEDS_ATTENTION", "HIGH_RISK"];
  const next = Math.min(order.length - 1, HEALTH_STATE_RANK[state] + 1);
  return order[next];
}

const HEALTH_HEADLINE: Record<PortfolioHealthState, string> = {
  HEALTHY: "Healthy",
  WATCH: "Watch",
  NEEDS_ATTENTION: "Needs Attention",
  HIGH_RISK: "High Risk",
};

function buildPortfolioHealth(params: {
  metrics: PortfolioMetrics;
  correlation: PortfolioCorrelationResult;
  volatileSymbols: Set<string>;
  ownedSnapshots: DecisionSnapshot[];
  heldConflictFindings: ConflictFinding[];
  topConcentrationSymbols: { symbol: string; weightPercent: number }[];
  /** The highest-severity real category-level concentration insight, if any — same `getPortfolioIntelligence()` output `/portfolio` already renders, reused here rather than re-derived, since `riskRating` can be "elevated" from category-level concentration (e.g. three different equities) even when no single SYMBOL crosses the dominant-holding threshold. */
  categoryConcentration: PortfolioIntelligence["concentration"][number] | null;
  holdingCount: number;
}): PortfolioHealth {
  const {
    metrics,
    correlation,
    volatileSymbols,
    ownedSnapshots,
    heldConflictFindings,
    topConcentrationSymbols,
    categoryConcentration,
  } = params;

  if (params.holdingCount === 0) {
    return {
      state: "HEALTHY",
      headline: HEALTH_HEADLINE.HEALTHY,
      explanation: "No holdings yet — add a position to see Wavjor's portfolio health assessment here.",
      reasons: ["state:no-holdings"],
    };
  }

  const riskModel = computePortfolioRiskModel({
    concentrationRiskRating: metrics.riskRating,
    correlation,
    volatileHoldingCount: volatileSymbols.size,
    holdingCount: params.holdingCount,
  });

  let state = HEALTH_STATE_FROM_BAND[riskModel.band];
  const reasons = [...riskModel.reasons];

  const invalidatingSymbol = ownedSnapshots.find((s) => s.thesisHealthState === "INVALIDATING");
  const criticalContradictionSymbol = ownedSnapshots.find((s) => s.contradictionSeverity === "CRITICAL");
  if (invalidatingSymbol || criticalContradictionSymbol) {
    state = escalate(state);
    if (invalidatingSymbol) reasons.push(`thesis:invalidating:${invalidatingSymbol.symbol}`);
    if (criticalContradictionSymbol) reasons.push(`contradiction:critical:${criticalContradictionSymbol.symbol}`);
  }

  const riskFitSymbols = ownedSnapshots.filter((s) => s.decisionBasis === "PERSONAL_RISK_FIT").map((s) => s.symbol);
  if (riskFitSymbols.length > 0) {
    reasons.push(`risk-profile-conflict:${riskFitSymbols.join(",")}`);
    if (state === "HEALTHY") state = "WATCH";
  }

  if (heldConflictFindings.length > 0) {
    reasons.push(`conflicting-recommendations:${heldConflictFindings.length}`);
    if (state === "HEALTHY") state = "WATCH";
  }

  // Build one specific, evidence-grounded explanation — most severe real
  // reason leads, matching the spec's own worked example style.
  let explanation: string;
  if (invalidatingSymbol) {
    explanation = `${invalidatingSymbol.symbol}'s thesis has invalidated — Wavjor's own evidence no longer supports the case this position was built on.`;
  } else if (criticalContradictionSymbol) {
    explanation = `${criticalContradictionSymbol.symbol} currently has critically conflicting evidence, which is why its outlook is unsettled right now.`;
  } else if (riskModel.hiddenOverlapCount > 0 && topConcentrationSymbols.length >= 2) {
    const [a, b] = topConcentrationSymbols;
    const combined = (a.weightPercent + b.weightPercent).toFixed(1);
    explanation = `${metrics.totalPnlValue >= 0 ? "Portfolio performance is positive, but concentration" : "Concentration"} in ${a.symbol} and ${b.symbol} (${combined}% combined) is increasing downside sensitivity, since these positions may move together under stress.`;
  } else if (
    topConcentrationSymbols.length > 0 &&
    topConcentrationSymbols[0].weightPercent >= SINGLE_HOLDING_RISK_THRESHOLD
  ) {
    const top = topConcentrationSymbols[0];
    explanation = `${top.symbol} alone makes up ${top.weightPercent.toFixed(1)}% of your portfolio — a single-position move like this has an outsized effect on your total balance.`;
  } else if (metrics.riskRating === "elevated" && categoryConcentration) {
    explanation = categoryConcentration.description;
  } else if (riskFitSymbols.length > 0) {
    explanation = `${riskFitSymbols.join(", ")} ${riskFitSymbols.length === 1 ? "is" : "are"} currently held in a way that doesn't fully match your risk profile.`;
  } else if (heldConflictFindings.length > 0) {
    explanation = "Wavjor is currently seeing conflicting signals on part of your portfolio worth a closer look.";
  } else if (metrics.riskRating === "moderate") {
    explanation = `Diversification index is ${metrics.diversificationIndex}/100 — reasonably spread, with room to diversify further.`;
  } else {
    explanation = `Diversification index is ${metrics.diversificationIndex}/100 — no single position or category dominates your portfolio right now.`;
  }

  return { state, headline: HEALTH_HEADLINE[state], explanation, reasons };
}

// ---------------------------------------------------------------------------
// What Needs Attention
// ---------------------------------------------------------------------------

const ATTENTION_RANK: Record<AttentionCategory, number> = {
  THESIS_WEAKENING: 0,
  POSITION_HEALTH_DETERIORATION: 1,
  CONFLICTING_ACTIONS: 2,
  HIGH_CONCENTRATION: 3,
  CORRELATION_RISK: 4,
  RISK_PROFILE_CONFLICT: 5,
  DRAWDOWN_CONTRIBUTION: 6,
  ASSET_CLASS_CONCENTRATION: 7,
  CAPITAL_CONSTRAINT: 8,
  DATA_QUALITY: 9,
};

const MAX_ATTENTION_ITEMS = 3;

function buildNeedsAttention(params: {
  metrics: PortfolioMetrics;
  correlation: PortfolioCorrelationResult;
  ownedSnapshots: DecisionSnapshot[];
  heldConflictFindings: ConflictFinding[];
  deployableCapital: DeployableCapitalContext | null;
  topConcentrationSymbols: { symbol: string; weightPercent: number }[];
  categoryConcentration: PortfolioIntelligence["concentration"][number] | null;
  contributionsWithMultipleRiskFactors: { symbol: string; riskContributors: string[] }[];
  costBasisEstimatedSymbols: string[];
}): AttentionItem[] {
  const items: AttentionItem[] = [];

  const weakening = params.ownedSnapshots.filter(
    (s) =>
      s.thesisHealthTrend === "DETERIORATING" ||
      s.thesisHealthTrend === "RAPIDLY_DETERIORATING" ||
      s.thesisHealthState === "WEAK" ||
      s.thesisHealthState === "FRAGILE",
  );
  if (weakening.length > 0) {
    const worst = [...weakening].sort((a, b) => a.thesisHealthScore - b.thesisHealthScore)[0];
    items.push({
      category: "THESIS_WEAKENING",
      label: "Thesis weakening",
      symbols: [worst.symbol],
      issue: `${worst.symbol}'s thesis is currently ${worst.thesisHealthState.toLowerCase()}${worst.thesisHealthTrend === "DETERIORATING" || worst.thesisHealthTrend === "RAPIDLY_DETERIORATING" ? " and deteriorating" : ""}.`,
      whyItMatters: `A weakening thesis on a held position means the original case for owning ${worst.symbol} is losing support from real evidence.`,
      watching: `Whether ${worst.symbol}'s thesis stabilizes or deteriorates further.`,
      rank: ATTENTION_RANK.THESIS_WEAKENING,
    });
  }

  const deteriorating = params.ownedSnapshots.filter(
    (s) =>
      (s.urgency === "HIGH" || s.urgency === "CRITICAL") &&
      (s.action === "CONSIDER_REDUCING" || s.action === "CONSIDER_SELLING"),
  );
  if (deteriorating.length > 0) {
    const symbols = deteriorating.map((s) => s.symbol);
    items.push({
      category: "POSITION_HEALTH_DETERIORATION",
      label: "Position health deteriorating",
      symbols,
      issue: `${symbols.join(", ")} ${symbols.length === 1 ? "is" : "are"} flagged ${HUMAN_ACTION_LABEL[deteriorating[0].action].toLowerCase()} with high urgency.`,
      whyItMatters: "High-urgency reduce/sell signals on owned positions mean Wavjor sees a meaningful, time-sensitive change in this position's outlook.",
      watching: `Whether ${symbols.join(", ")} ${symbols.length === 1 ? "recovers" : "recover"} or the signal strengthens further.`,
      rank: ATTENTION_RANK.POSITION_HEALTH_DETERIORATION,
    });
  }

  if (params.heldConflictFindings.length > 0) {
    const symbols = Array.from(
      new Set(params.heldConflictFindings.map((f) => f.entity.symbol).filter((s): s is string => Boolean(s))),
    );
    const strongest = [...params.heldConflictFindings].sort((a, b) => b.severity - a.severity)[0];
    items.push({
      category: "CONFLICTING_ACTIONS",
      label: "Conflicting signals",
      symbols,
      issue: strongest.headline,
      whyItMatters: "Wavjor is seeing two signals point in different directions on this position, which means the picture right now is genuinely mixed rather than settled.",
      watching: "Whether one side of the conflict resolves as new evidence comes in.",
      rank: ATTENTION_RANK.CONFLICTING_ACTIONS,
    });
  }

  const riskFit = params.ownedSnapshots.filter((s) => s.decisionBasis === "PERSONAL_RISK_FIT");
  if (riskFit.length > 0) {
    const symbols = riskFit.map((s) => s.symbol);
    items.push({
      category: "RISK_PROFILE_CONFLICT",
      label: "Risk profile conflict",
      symbols,
      issue: `${symbols.join(", ")} ${symbols.length === 1 ? "is" : "are"} currently being evaluated primarily against your risk profile, not just market evidence.`,
      whyItMatters: "This means your own stated risk tolerance — not just the market case — is the deciding factor in Wavjor's current view of this position.",
      watching: `Whether ${symbols.join(", ")} ${symbols.length === 1 ? "moves" : "move"} back into alignment with your risk profile.`,
      rank: ATTENTION_RANK.RISK_PROFILE_CONFLICT,
    });
  }

  if (params.metrics.riskRating === "elevated" && params.topConcentrationSymbols.length > 0) {
    const top = params.topConcentrationSymbols.slice(0, 2);
    const combined = top.reduce((sum, t) => sum + t.weightPercent, 0);
    const symbols = top.map((t) => t.symbol);
    const issue =
      symbols.length === 1
        ? `${symbols[0]} alone represents ${combined.toFixed(1)}% of portfolio value.`
        : `${symbols.join(" and ")} together represent ${combined.toFixed(1)}% of portfolio value.`;
    items.push({
      category: "HIGH_CONCENTRATION",
      label: "High concentration",
      symbols,
      issue,
      whyItMatters: "A correlated downside move in a small number of positions this large could have an outsized effect on your total balance.",
      watching: `Whether ${symbols.join(" and ")}'s correlation and thesis health deteriorate further.`,
      rank: ATTENTION_RANK.HIGH_CONCENTRATION,
    });
  } else if (params.metrics.riskRating === "elevated" && params.categoryConcentration) {
    // Elevated purely from category-level weight distribution (e.g. three
    // different equities), with no single holding crossing the dominant-
    // holding threshold — real per `getPortfolioIntelligence()`, just a
    // different shape of concentration than "one position."
    items.push({
      category: "HIGH_CONCENTRATION",
      label: "High concentration",
      symbols: [],
      issue: params.categoryConcentration.description,
      whyItMatters: "Even without one single position dominating, this category-level concentration increases how much a single market move can affect your total balance.",
      watching: "Whether this category's combined share of your portfolio rises or falls as positions move.",
      rank: ATTENTION_RANK.HIGH_CONCENTRATION,
    });
  }

  if (params.correlation.hiddenOverlapPairs.length > 0) {
    const pair = params.correlation.hiddenOverlapPairs[0];
    items.push({
      category: "CORRELATION_RISK",
      label: "Correlation risk",
      symbols: [pair.symbolA, pair.symbolB],
      issue: `${pair.symbolA} and ${pair.symbolB} have moved together closely (r=${pair.correlation.toFixed(2)}) over their shared price history.`,
      whyItMatters: "Positions that move together may behave similarly during market stress, reducing the real diversification benefit of holding both.",
      watching: `Whether ${pair.symbolA} and ${pair.symbolB}'s correlation increases further.`,
      rank: ATTENTION_RANK.CORRELATION_RISK,
    });
  }

  if (params.contributionsWithMultipleRiskFactors.length > 0) {
    const worst = params.contributionsWithMultipleRiskFactors[0];
    items.push({
      category: "DRAWDOWN_CONTRIBUTION",
      label: "Compounding risk factors",
      symbols: [worst.symbol],
      issue: `${worst.symbol} combines multiple real risk factors: ${worst.riskContributors.join(", ")}.`,
      whyItMatters: `${worst.symbol} isn't just large in your portfolio — it also carries additional risk factors that compound with its size.`,
      watching: `Whether these combined factors on ${worst.symbol} ease or intensify.`,
      rank: ATTENTION_RANK.DRAWDOWN_CONTRIBUTION,
    });
  }

  if (params.deployableCapital && (params.deployableCapital.status === "UNKNOWN" || params.deployableCapital.deployableCapital === 0)) {
    items.push({
      category: "CAPITAL_CONSTRAINT",
      label: "Capital constraint",
      symbols: [],
      issue:
        params.deployableCapital.status === "UNKNOWN"
          ? "Your available capital to invest isn't set, so Wavjor can't factor it into buy/add decisions."
          : "You currently have no deployable capital available for new positions.",
      whyItMatters: "Without a known deployable-capital figure, Wavjor can't tell you whether acting on a buy/add signal is actually feasible right now.",
      watching: null,
      rank: ATTENTION_RANK.CAPITAL_CONSTRAINT,
    });
  }

  if (params.costBasisEstimatedSymbols.length > 0) {
    items.push({
      category: "DATA_QUALITY",
      label: "Data quality",
      symbols: params.costBasisEstimatedSymbols,
      issue: `${params.costBasisEstimatedSymbols.join(", ")} ${params.costBasisEstimatedSymbols.length === 1 ? "has" : "have"} an estimated (not exact) cost basis.`,
      whyItMatters: "P&L figures for these positions are approximations, not exact numbers, until a real average cost is entered.",
      watching: null,
      rank: ATTENTION_RANK.DATA_QUALITY,
    });
  }

  return items.sort((a, b) => a.rank - b.rank).slice(0, MAX_ATTENTION_ITEMS);
}

// ---------------------------------------------------------------------------
// What's Working / What's Hurting
// ---------------------------------------------------------------------------

function buildWorkingHurting(params: {
  portfolioIntelligence: PortfolioIntelligence;
  ownedSnapshotBySymbol: Map<string, DecisionSnapshot>;
}): WorkingHurting {
  const RANK_WORD = ["Largest", "2nd largest", "3rd largest"];

  const topContributors = params.portfolioIntelligence.topContributors.map((mover, index) => ({
    symbol: mover.symbol,
    name: mover.name,
    amount: mover.totalReturn,
    percent: mover.totalReturnPercent,
    weightPercent: mover.weightPercent,
    contextLabel: `${RANK_WORD[index] ?? "Contributor"} positive contributor · ${mover.weightPercent.toFixed(1)}% portfolio exposure`,
  }));

  const topDetractors = params.portfolioIntelligence.topDetractors.map((mover, index) => {
    const snapshot = params.ownedSnapshotBySymbol.get(mover.symbol.toUpperCase());
    const weakening =
      snapshot &&
      (snapshot.thesisHealthTrend === "DETERIORATING" ||
        snapshot.thesisHealthTrend === "RAPIDLY_DETERIORATING" ||
        snapshot.thesisHealthState === "WEAK" ||
        snapshot.thesisHealthState === "FRAGILE" ||
        snapshot.thesisHealthState === "INVALIDATING");
    const rankWord = RANK_WORD[index] ?? "Detractor";
    return {
      symbol: mover.symbol,
      name: mover.name,
      amount: mover.totalReturn,
      percent: mover.totalReturnPercent,
      weightPercent: mover.weightPercent,
      contextLabel: weakening
        ? `${rankWord} detractor · thesis currently weakening`
        : `${rankWord} detractor · ${mover.weightPercent.toFixed(1)}% portfolio exposure`,
    };
  });

  return { topContributors, topDetractors };
}

// ---------------------------------------------------------------------------
// Portfolio Structure
// ---------------------------------------------------------------------------

function buildStructure(params: {
  metrics: PortfolioMetrics;
  correlation: PortfolioCorrelationResult;
  exposure: ReturnType<typeof computeAssetClassExposure>;
  cashBalance: number;
  deployableCapital: DeployableCapitalContext | null;
  effectiveRiskProfile: string | null;
  riskFitSymbolCount: number;
  topConcentrationSymbols: { symbol: string; weightPercent: number }[];
}): StructureInsight[] {
  const insights: StructureInsight[] = [];

  insights.push({
    topic: "CONCENTRATION",
    label: "Concentration & diversification",
    description:
      params.topConcentrationSymbols.length > 0
        ? `Diversification index is ${params.metrics.diversificationIndex}/100. ${params.topConcentrationSymbols[0].symbol} is your largest position at ${params.topConcentrationSymbols[0].weightPercent.toFixed(1)}% of portfolio value.`
        : `Diversification index is ${params.metrics.diversificationIndex}/100.`,
    percent: params.metrics.diversificationIndex,
  });

  insights.push({
    topic: "CORRELATION",
    label: "Correlation",
    description:
      params.correlation.status === "INSUFFICIENT_DATA"
        ? "Not enough overlapping price history yet to assess correlation between your holdings — unknown, not zero."
        : params.correlation.hiddenOverlapPairs.length > 0
          ? `${params.correlation.hiddenOverlapPairs.length} pair${params.correlation.hiddenOverlapPairs.length === 1 ? "" : "s"} of holdings may behave similarly during market stress (${params.correlation.hiddenOverlapPairs.map((p) => `${p.symbolA}/${p.symbolB}`).join(", ")}).`
          : params.correlation.pairs.length > 0
            ? "No meaningfully correlated pairs detected among your holdings' price history."
            : "Only one holding — nothing to correlate against yet.",
    percent: null,
  });

  if (params.exposure.assetClass.length > 0) {
    const top = params.exposure.assetClass[0];
    insights.push({
      topic: "ASSET_CLASS_EXPOSURE",
      label: "Asset-class exposure",
      description:
        params.exposure.assetClass.length === 1
          ? `100% of your portfolio is in ${ASSET_TYPE_LABEL[top.assetType]}.`
          : `${top.weightPercent.toFixed(1)}% of your portfolio is in ${ASSET_TYPE_LABEL[top.assetType]}, across ${params.exposure.assetClass.length} asset classes total. Sector/industry exposure isn't available yet.`,
      percent: top.weightPercent,
    });
  }

  const totalBalance = params.metrics.totalBalance;
  const cashPercent = totalBalance > 0 ? (params.cashBalance / totalBalance) * 100 : 0;
  insights.push({
    topic: "CASH_UTILIZATION",
    label: "Cash utilization",
    description:
      params.deployableCapital?.deployableCapital != null
        ? `${cashPercent.toFixed(1)}% of your total wallet is cash; $${params.deployableCapital.deployableCapital.toLocaleString("en-US")} is currently marked deployable.`
        : cashPercent >= HIGH_CASH_UTILIZATION_FLOOR_PERCENT
          ? `${cashPercent.toFixed(1)}% of your total wallet is cash. Set a deployable-capital amount so Wavjor can factor it into buy/add decisions.`
          : `${cashPercent.toFixed(1)}% of your total wallet is cash.`,
    percent: cashPercent,
  });

  if (params.effectiveRiskProfile) {
    insights.push({
      topic: "RISK_PROFILE_FIT",
      label: "Risk profile fit",
      description:
        params.riskFitSymbolCount > 0
          ? `Your profile is ${params.effectiveRiskProfile.toLowerCase()}. ${params.riskFitSymbolCount} position${params.riskFitSymbolCount === 1 ? " is" : "s are"} currently held in a way largely driven by that profile rather than market evidence alone.`
          : `Your profile is ${params.effectiveRiskProfile.toLowerCase()}, and Wavjor's current position decisions are primarily evidence-driven, not profile-constrained.`,
      percent: null,
    });
  }

  return insights;
}

// ---------------------------------------------------------------------------
// What Wavjor Is Watching
// ---------------------------------------------------------------------------

const MAX_WATCHING_ITEMS = 4;

function buildWatching(params: {
  correlation: PortfolioCorrelationResult;
  ownedSnapshots: DecisionSnapshot[];
  metrics: PortfolioMetrics;
  topConcentrationSymbols: { symbol: string; weightPercent: number }[];
  effectiveRiskProfile: string | null;
  deployableCapital: DeployableCapitalContext | null;
}): WatchingItem[] {
  const items: WatchingItem[] = [];

  if (params.correlation.hiddenOverlapPairs.length > 0) {
    const pair = params.correlation.hiddenOverlapPairs[0];
    items.push({
      label: "Correlation",
      description: `Whether ${pair.symbolA} and ${pair.symbolB} become more correlated as market conditions shift.`,
    });
  }

  const deteriorating = params.ownedSnapshots.find((s) => s.thesisHealthTrend === "DETERIORATING");
  if (deteriorating) {
    items.push({
      label: "Thesis health",
      description: `Whether ${deteriorating.symbol}'s thesis continues to weaken or stabilizes.`,
    });
  }

  if (params.metrics.riskRating !== "low" && params.effectiveRiskProfile && params.topConcentrationSymbols.length > 0) {
    items.push({
      label: "Risk alignment",
      description: `Whether ${params.topConcentrationSymbols[0].symbol} remains aligned with your ${params.effectiveRiskProfile.toLowerCase()} risk profile as it moves.`,
    });
  }

  const reduceOrSell = params.ownedSnapshots.filter(
    (s) => s.action === "CONSIDER_REDUCING" || s.action === "CONSIDER_SELLING",
  );
  if (reduceOrSell.length >= 2) {
    items.push({
      label: "Simultaneous signals",
      description: `Whether these ${reduceOrSell.length} simultaneous reduce/sell signals (${reduceOrSell.map((s) => s.symbol).join(", ")}) compound your portfolio-level risk.`,
    });
  }

  if (params.deployableCapital?.status === "UNKNOWN" || params.deployableCapital?.status === "STALE") {
    items.push({
      label: "Available capital",
      description: "Whether your deployable capital becomes known/current, so buy/add feasibility can be assessed accurately.",
    });
  }

  if (
    items.length < MAX_WATCHING_ITEMS &&
    params.metrics.riskRating === "moderate" &&
    params.topConcentrationSymbols.length > 0
  ) {
    items.push({
      label: "Concentration drift",
      description: "Whether concentration naturally rises or falls as your positions move.",
    });
  }

  return items.slice(0, MAX_WATCHING_ITEMS);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function composePortfolioIntelligenceV2(input: PortfolioIntelligenceV2Input): PortfolioIntelligenceV2 {
  const {
    holdings,
    metrics,
    exchangeRates,
    cashBalance,
    portfolioIntelligence,
    correlation,
    volatileSymbols,
    snapshots,
    conflictFindings,
    deployableCapital,
    effectiveRiskProfile,
  } = input;

  const heldSymbols = new Set(holdings.map((h) => h.symbol.toUpperCase()));
  const ownedSnapshots = snapshots.filter((s) => s.owned);
  const ownedSnapshotBySymbol = ownedSnapshotsBySymbol(snapshots);
  const heldConflictFindings = conflictFindings.filter((f) => f.entity.symbol && heldSymbols.has(f.entity.symbol.toUpperCase()));

  const perHoldingWeight = holdings.map((h) => ({
    symbol: h.symbol,
    weightPercent: weightPercentFor(h, exchangeRates, metrics.totalBalance),
    assetType: h.assetType,
  }));

  const topConcentrationSymbols = [...perHoldingWeight]
    .filter((h) => h.weightPercent >= SINGLE_HOLDING_WATCH_THRESHOLD)
    .sort((a, b) => b.weightPercent - a.weightPercent)
    .map((h) => ({ symbol: h.symbol, weightPercent: h.weightPercent }));

  const concentrationGuardSymbols = new Set(
    perHoldingWeight.filter((h) => h.weightPercent >= SINGLE_HOLDING_RISK_THRESHOLD).map((h) => h.symbol.toUpperCase()),
  );

  const exposure = computeAssetClassExposure(perHoldingWeight);

  const contributions = computePositionContributions({
    holdings: perHoldingWeight,
    correlation,
    volatileSymbols,
    concentrationGuardSymbols,
  });

  const contributionsWithMultipleRiskFactors = contributions.filter((c) => c.riskContributors.length >= 2);

  const riskFitSymbolCount = ownedSnapshots.filter((s) => s.decisionBasis === "PERSONAL_RISK_FIT").length;

  // `allocation` (and therefore `concentration`) groups by asset CATEGORY,
  // not by individual holding — `riskRating` can be "elevated" purely from
  // category-level weight distribution even when no single symbol crosses
  // `SINGLE_HOLDING_RISK_THRESHOLD`. Reused as-is (never re-derived) so
  // Health/Needs-Attention agree with what `/portfolio` already shows.
  const categoryConcentration =
    [...portfolioIntelligence.concentration].sort((a, b) => b.percent - a.percent).find((c) => c.severity === "risk") ??
    null;

  const health = buildPortfolioHealth({
    metrics,
    correlation,
    volatileSymbols,
    ownedSnapshots,
    heldConflictFindings,
    topConcentrationSymbols,
    categoryConcentration,
    holdingCount: holdings.length,
  });

  const needsAttention = buildNeedsAttention({
    metrics,
    correlation,
    ownedSnapshots,
    heldConflictFindings,
    deployableCapital,
    topConcentrationSymbols,
    categoryConcentration,
    contributionsWithMultipleRiskFactors,
    costBasisEstimatedSymbols: holdings.filter((h) => h.costBasisEstimated).map((h) => h.symbol),
  });

  const workingHurting = buildWorkingHurting({ portfolioIntelligence, ownedSnapshotBySymbol });

  const structure = buildStructure({
    metrics,
    correlation,
    exposure,
    cashBalance,
    deployableCapital,
    effectiveRiskProfile,
    riskFitSymbolCount,
    topConcentrationSymbols,
  });

  const watching = buildWatching({
    correlation,
    ownedSnapshots,
    metrics,
    topConcentrationSymbols,
    effectiveRiskProfile,
    deployableCapital,
  });

  return {
    generatedAt: new Date().toISOString(),
    health,
    needsAttention,
    workingHurting,
    structure,
    watching,
    dataAvailability: { correlationStatus: correlation.status, holdingCount: holdings.length },
  };
}

// ---------------------------------------------------------------------------
// Part 2 — Holdings Preview
// ---------------------------------------------------------------------------

const MAX_HOLDINGS_PREVIEW_ROWS = 4;

const THESIS_HEALTH_TONE: Record<string, HoldingsPreviewRow["healthTone"]> = {
  VERY_STRONG: "positive",
  STRONG: "positive",
  HEALTHY: "positive",
  FRAGILE: "caution",
  WEAK: "negative",
  INVALIDATING: "negative",
};

function healthLabelForSnapshot(snapshot: DecisionSnapshot | undefined): {
  label: string;
  tone: HoldingsPreviewRow["healthTone"];
} {
  if (!snapshot) return { label: "Not yet evaluated", tone: "neutral" };
  const base = THESIS_HEALTH_TONE[snapshot.thesisHealthState] ?? "neutral";
  const deteriorating = snapshot.thesisHealthTrend === "DETERIORATING" || snapshot.thesisHealthTrend === "RAPIDLY_DETERIORATING";
  const label = deteriorating
    ? `${snapshot.thesisHealthState.charAt(0)}${snapshot.thesisHealthState.slice(1).toLowerCase()} · weakening`
    : `${snapshot.thesisHealthState.charAt(0)}${snapshot.thesisHealthState.slice(1).toLowerCase()}`;
  const tone: HoldingsPreviewRow["healthTone"] = deteriorating && base === "positive" ? "caution" : base;
  return { label, tone };
}

/**
 * The one place a `PortfolioHolding` + its (optional) `DecisionSnapshot`
 * become one `HoldingsPreviewRow` — used by BOTH the Dashboard's compact
 * `buildHoldingsPreview()` (below) and the Portfolio page's full Holdings
 * table (`components/portfolio/holdings-table.tsx`), so a holding's action/
 * health/concentration reads identically everywhere it's shown ("Do not
 * maintain two different versions of Portfolio Intelligence logic").
 */
export function buildHoldingsRows(params: {
  holdings: PortfolioHolding[];
  metrics: PortfolioMetrics;
  exchangeRates: Record<string, number>;
  snapshots: DecisionSnapshot[];
}): HoldingsPreviewRow[] {
  const snapshotBySymbol = ownedSnapshotsBySymbol(params.snapshots);

  return params.holdings.map((holding) => {
    const snapshot = snapshotBySymbol.get(holding.symbol.toUpperCase());
    const weightPercent = weightPercentFor(holding, params.exchangeRates, params.metrics.totalBalance);
    const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, params.exchangeRates);
    const usdReturn = convertHoldingValueToUsd(holding, holding.totalReturn, params.exchangeRates);
    const { label, tone } = healthLabelForSnapshot(snapshot);

    return {
      symbol: holding.symbol,
      name: holding.name,
      action: snapshot?.action ?? null,
      decisionBasis: snapshot?.decisionBasis ?? null,
      value: usdValue,
      weightPercent,
      pnlValue: usdReturn,
      pnlPercent: holding.totalReturnPercent,
      isConcentrated: weightPercent >= SINGLE_HOLDING_WATCH_THRESHOLD,
      healthLabel: label,
      healthTone: tone,
    };
  });
}

export function buildHoldingsPreview(params: {
  holdings: PortfolioHolding[];
  metrics: PortfolioMetrics;
  exchangeRates: Record<string, number>;
  snapshots: DecisionSnapshot[];
  max?: number;
}): HoldingsPreviewSelection {
  const max = params.max ?? MAX_HOLDINGS_PREVIEW_ROWS;
  const rows = buildHoldingsRows(params);

  const needsAttention = rows.filter(
    (row) =>
      row.action === "CONSIDER_REDUCING" ||
      row.action === "CONSIDER_SELLING" ||
      row.healthTone === "negative" ||
      row.healthTone === "caution",
  );

  if (needsAttention.length > 0) {
    const sorted = [...needsAttention].sort((a, b) => b.weightPercent - a.weightPercent);
    return {
      mode: "ATTENTION",
      rows: sorted.slice(0, max),
      moreCount: Math.max(0, rows.length - Math.min(sorted.length, max)),
    };
  }

  const byValue = [...rows].sort((a, b) => b.value - a.value);
  return {
    mode: "LARGEST",
    rows: byValue.slice(0, max),
    moreCount: Math.max(0, rows.length - Math.min(byValue.length, max)),
  };
}

