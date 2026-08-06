import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { mockAssets } from "@/lib/mock-assets-data";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { EnvironmentSignal } from "@/lib/environment-signals";
import type {
  IntelligenceSignal,
  SignalDirection,
  SignalStrength,
} from "@/features/intelligence-engine/types";

/** Which real holding categories (`mockAssets[].category`, the same catalog `computeStressScenarios()`/`computePortfolioMetrics()` already key off) a given environment signal is actually about — used only to boost `personalImpact` when the user genuinely has exposure, never to infer a sector/macro regime beyond what `buildEnvironmentSignals()` itself already states (section 20's hard limit). */
const SIGNAL_RELATED_CATEGORIES: Record<string, string[]> = {
  "us-market": ["us-stock", "etf"],
  technology: ["us-stock"],
  bist: ["bist"],
};

function hasRelatedExposure(facts: IntelligenceFacts, environmentSignalId: string): boolean {
  const categories = SIGNAL_RELATED_CATEGORIES[environmentSignalId] ?? [];
  if (categories.length === 0) return false;
  return facts.holdings.some((holding) => {
    const asset = mockAssets.find((item) => item.symbol === holding.symbol);
    return asset ? categories.includes(asset.category) : false;
  });
}

/** Reused by `emerging-opportunity.ts` for its "market/sector confirmation" evidence requirement — the same real category catalog, not a second lookup. */
export function categoryForSymbol(symbol: string): string | null {
  return mockAssets.find((item) => item.symbol === symbol)?.category ?? null;
}

/** True only when a real, currently-"up" `EnvironmentSignal` genuinely covers this symbol's real category — never a guessed sector/theme. */
export function isCategoryConfirmedByEnvironment(
  category: string | null,
  environmentSignals: EnvironmentSignal[],
): boolean {
  if (!category) return false;
  return Object.entries(SIGNAL_RELATED_CATEGORIES).some(([environmentSignalId, categories]) => {
    if (!categories.includes(category)) return false;
    const signal = environmentSignals.find((item) => item.id === environmentSignalId);
    return signal?.direction === "up";
  });
}

function directionFrom(signal: EnvironmentSignal): SignalDirection {
  if (signal.direction === "up") return "positive";
  if (signal.direction === "down") return "negative";
  return "neutral";
}

function strengthFrom(signal: EnvironmentSignal): SignalStrength {
  if (signal.direction === "neutral") return "WEAK";
  return signal.strengthLabel === "Strong" || signal.strengthLabel === "Weak"
    ? "STRONG"
    : "MODERATE";
}

/**
 * Section 20 — reuses `buildEnvironmentSignals()` (already shared with the
 * Dashboard's "What Changed" strip) verbatim. States are limited to
 * POSITIVE/NEUTRAL/NEGATIVE, one per real index-derived signal — no macro
 * regime, sector-breadth, or Fed-impact inference, since none of that data
 * exists in this app (see the DATA AUDIT).
 */
export function evaluateMarketEnvironment(facts: IntelligenceFacts): IntelligenceSignal[] {
  return facts.environmentSignals.map((environmentSignal) => {
    const related = hasRelatedExposure(facts, environmentSignal.id);
    return finalizeSignal({
      id: signalId("market-environment", environmentSignal.id),
      evaluator: "market-environment",
      entity: { type: "market-index", symbol: null, label: environmentSignal.label },
      direction: directionFrom(environmentSignal),
      strength: strengthFrom(environmentSignal),
      confidence: 85,
      personalImpact: related ? 55 : 25,
      novelty: BASELINE_STATE_NOVELTY,
      headline: `${environmentSignal.label}: ${environmentSignal.strengthLabel.toLowerCase()}`,
      description: environmentSignal.description,
      evidence: [
        {
          metric: environmentSignal.label,
          value: environmentSignal.strengthLabel,
          unit: null,
          source: "getMarketIndices() -> buildEnvironmentSignals()",
          timeframe: "today",
        },
      ],
    });
  });
}
