import type { DecisionBasis } from "@/features/human-action-engine/decision-basis";
import type { HumanAction } from "@/features/human-action-engine/types";

/**
 * Portfolio Intelligence V2 — the shared output contract for
 * `v2-composer.ts`, composed once server-side per request
 * (`features/portfolio-intelligence/service.ts`'s `getPortfolioPageData()`)
 * and consumed by `/portfolio`'s detailed sections plus the Dashboard's
 * compact Holdings Preview. Every field here traces back to a real,
 * already-computed value (`computePortfolioMetrics`, `getPortfolioIntelligence`,
 * the Portfolio Intelligence V1 modules — correlation/exposure/risk-model/
 * contribution — or a real `DecisionSnapshot`/`ConflictFinding`) — nothing
 * here is a second, independently-invented scoring model. See
 * `v2-composer.ts`'s own doc comment for exactly which real inputs feed
 * which output field.
 */

export type PortfolioHealthState = "HEALTHY" | "WATCH" | "NEEDS_ATTENTION" | "HIGH_RISK";

export type PortfolioHealth = {
  state: PortfolioHealthState;
  headline: string;
  /** One-to-two sentence, evidence-specific explanation — never a generic filler sentence when a more specific real reason is available. */
  explanation: string;
  /** Machine-readable reason codes this state/explanation was built from (mirrors `risk-model.ts`'s `reasons[]` convention) — for tests/traceability, never shown raw in the UI. */
  reasons: string[];
};

export type AttentionCategory =
  | "HIGH_CONCENTRATION"
  | "CORRELATION_RISK"
  | "THESIS_WEAKENING"
  | "POSITION_HEALTH_DETERIORATION"
  | "RISK_PROFILE_CONFLICT"
  | "CONFLICTING_ACTIONS"
  | "CAPITAL_CONSTRAINT"
  | "ASSET_CLASS_CONCENTRATION"
  | "DRAWDOWN_CONTRIBUTION"
  | "DATA_QUALITY";

export type AttentionItem = {
  category: AttentionCategory;
  label: string;
  /** Symbol this item is anchored to, when it's about one/two specific positions — null for a portfolio-wide item (e.g. capital constraint). */
  symbols: string[];
  /** "WHAT IS THE ISSUE?" */
  issue: string;
  /** "WHY DOES IT MATTER?" */
  whyItMatters: string;
  /** "WHAT IS WAVJOR WATCHING?" — may be null when the item is a one-time data-quality note with nothing ongoing to monitor. */
  watching: string | null;
  /** Internal priority used only for ranking/selection — never rendered. */
  rank: number;
};

export type ContributorContext = {
  symbol: string;
  name: string;
  amount: number;
  percent: number;
  weightPercent: number;
  /** e.g. "Largest positive contributor · 32.7% portfolio exposure" or "Largest detractor · thesis currently weakening" — grounded only in real data, never invented. */
  contextLabel: string;
};

export type WorkingHurting = {
  topContributors: ContributorContext[];
  topDetractors: ContributorContext[];
};

export type StructureTopic =
  | "CONCENTRATION"
  | "CORRELATION"
  | "ASSET_CLASS_EXPOSURE"
  | "CASH_UTILIZATION"
  | "RISK_PROFILE_FIT";

export type StructureInsight = {
  topic: StructureTopic;
  label: string;
  description: string;
  /** Real 0-100 share this insight is anchored to, when one exists — null otherwise (e.g. correlation has no single percent). */
  percent: number | null;
};

export type WatchingItem = {
  label: string;
  description: string;
};

export type PortfolioIntelligenceV2 = {
  generatedAt: string;
  health: PortfolioHealth;
  needsAttention: AttentionItem[];
  workingHurting: WorkingHurting;
  structure: StructureInsight[];
  watching: WatchingItem[];
  dataAvailability: {
    correlationStatus: "COMPUTED" | "INSUFFICIENT_DATA";
    holdingCount: number;
  };
};

/** Part 2 — a compact per-holding row for the Dashboard's Holdings Preview, distinct from the full detailed `HoldingsTable` on `/portfolio`. */
export type HoldingsPreviewRow = {
  symbol: string;
  name: string;
  /** Null when Wavjor hasn't evaluated this symbol yet (no `DecisionSnapshot` row) — never a fabricated action. */
  action: HumanAction | null;
  decisionBasis: DecisionBasis | null;
  value: number;
  weightPercent: number;
  pnlValue: number;
  pnlPercent: number;
  /** True only when this holding's weight crosses the same concentration-watch threshold used elsewhere in Portfolio Intelligence — drives the "highlight only when meaningfully concentrated" rule. */
  isConcentrated: boolean;
  /** A short, real health label derived from the matching `DecisionSnapshot`'s thesis state/trend — "Not yet evaluated" when no snapshot exists. */
  healthLabel: string;
  healthTone: "positive" | "neutral" | "caution" | "negative";
};

export type HoldingsPreviewSelection = {
  /** "ATTENTION" when at least one holding needed surfacing first; "LARGEST" when the preview fell back to largest-by-value ordering. */
  mode: "ATTENTION" | "LARGEST";
  rows: HoldingsPreviewRow[];
  /** Holdings not shown in this compact preview — the full list lives on `/portfolio`. */
  moreCount: number;
};
