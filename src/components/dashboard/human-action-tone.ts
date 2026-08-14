import type { HumanActionTone } from "@/features/human-action-engine/presentation";

/**
 * Action-First UX V1 Phase 2/34 — the one place a `HumanActionTone` maps to
 * a design token, shared by every component that renders a
 * `HumanActionPresentation` (Radar card, Opportunity card, Intelligence
 * Drawer) so tone styling can never drift between surfaces. Controlled
 * semantics, never a raw green/red fill — strength comes from typography.
 */
export const HUMAN_ACTION_TONE_TEXT_CLASS: Record<HumanActionTone, string> = {
  positive: "text-opportunity",
  neutral: "text-foreground",
  caution: "text-gold",
  negative: "text-loss",
};
