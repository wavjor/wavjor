import { CircleDashed, Layers, Scale, Sparkles, TriangleAlert } from "lucide-react";
import type { FindingCategory, IntelligenceKind } from "@/components/dashboard/intelligence-types";

/**
 * Shared row/drawer visual vocabulary for every `IntelligenceKind` —
 * extracted so `intelligence-surface.tsx` (the feed rows) and
 * `intelligence-signal-drawer.tsx` (the detail view) can never drift out of
 * sync on which icon/label/color a kind gets. "risk-pattern" (Brain compound
 * finding) and "conflict" (Brain conflict finding) reuse the exact same
 * row/badge visual system as the three original story-derived kinds — no new
 * layout, just two more entries in each map.
 */
export const KIND_ICON: Record<IntelligenceKind, typeof Sparkles> = {
  opportunity: Sparkles,
  consideration: TriangleAlert,
  "market-shift": CircleDashed,
  "risk-pattern": Layers,
  conflict: Scale,
};

export const KIND_LABEL: Record<IntelligenceKind, string> = {
  opportunity: "Opportunity",
  consideration: "Consideration",
  "market-shift": "Market shift",
  "risk-pattern": "Risk pattern",
  conflict: "Conflict",
};

export const KIND_COLOR: Record<IntelligenceKind, string> = {
  opportunity: "text-opportunity",
  consideration: "text-loss",
  "market-shift": "text-intelligence",
  "risk-pattern": "text-loss",
  conflict: "text-intelligence",
};

/**
 * "What Matters to You Today"'s small category label accent — restrained
 * text-color-only differentiation (no background fills, no per-card visual
 * themes) so every card keeps one consistent surface treatment and only the
 * label color hints at meaning, per the Dashboard redesign's "color must
 * communicate meaning, not decorate" direction.
 */
export const CATEGORY_ACCENT_CLASS: Record<FindingCategory, string> = {
  "PORTFOLIO RISK": "text-loss",
  PERFORMANCE: "text-gain",
  MARKET: "text-intelligence",
  WATCHLIST: "text-primary",
  VOLATILITY: "text-gold",
  OPPORTUNITY: "text-opportunity",
  STRESS: "text-loss",
  OTHER: "text-muted-foreground",
};
