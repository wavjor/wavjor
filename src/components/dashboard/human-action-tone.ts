import type { HumanActionTone } from "@/features/human-action-engine/presentation";

/**
 * Action-First UX V1 Phase 2/34 — the one place a `HumanActionTone` maps to
 * a design token, shared by every component that renders a
 * `HumanActionPresentation` (Radar card, Opportunity card, Decision Drawer)
 * so tone styling can never drift between surfaces.
 *
 * Final Design Implementation Pass — the 4 semantic action colors named in
 * the design spec (deep premium emerald/coral/amber/slate — see
 * `globals.css`'s `--action-*` tokens), deliberately separate from the
 * champagne/gold primary-accent system (gold is reserved for CTAs/
 * selection/premium moments, never repurposed as an action-severity color).
 */
export const HUMAN_ACTION_TONE_TEXT_CLASS: Record<HumanActionTone, string> = {
  positive: "text-action-buy",
  neutral: "text-action-hold",
  caution: "text-action-wait",
  negative: "text-action-sell",
};
