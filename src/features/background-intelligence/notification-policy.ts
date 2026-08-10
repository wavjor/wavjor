import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";

/**
 * Phase 7 — deterministic notification-candidate derivation over Background
 * Intelligence items. Pure and read-only: this module decides WHICH items
 * would qualify for a notification, it does not write to the `notifications`
 * table itself. Wiring an actual write is deliberately deferred — doing so
 * would mean writing from a Dashboard read path into a table currently only
 * ever written by `features/alerts/trigger-engine.ts`, which is a scope
 * decision bigger than "surface background intelligence in the UI" and
 * belongs in its own reviewed phase. `service.ts` never calls
 * `deriveNotificationCandidates`; it exists so a future phase has a tested,
 * ready-to-wire policy rather than starting from scratch.
 *
 * The bar is deliberately high — notification fatigue is worse than a missed
 * notification. An item must be ALL of:
 * - CRITICAL or ATTENTION attention class (never NOTABLE/WATCHING/BACKGROUND_ONLY),
 * - genuinely new or materially changed this evaluation (never a recurring,
 *   unchanged, already-seen situation/signal),
 * - fully evidentiary: not simulated, LIVE/CACHED_LIVE provenance, and no
 *   trust caveat (a caveated item — including DATA_UNAVAILABLE-flavored
 *   states — can never produce a notification),
 * - at least MODERATE confidence (never INSUFFICIENT or LOW).
 */
export function isNotificationEligible(item: BackgroundIntelligenceItem): boolean {
  if (item.attentionClass !== "CRITICAL" && item.attentionClass !== "ATTENTION") return false;
  if (!item.isNewSinceLastView) return false;
  if (item.isSimulated) return false;
  if (item.provenance !== "LIVE" && item.provenance !== "CACHED_LIVE") return false;
  if (item.trustCaveat !== null) return false;
  if (item.confidenceLabel === "INSUFFICIENT" || item.confidenceLabel === "LOW") return false;
  return true;
}

export type BackgroundIntelligenceNotificationCandidate = {
  /** The originating `BackgroundIntelligenceItem.id` — the natural dedup key, since it's already stable per real signal/situation. */
  sourceItemId: string;
  type: "system";
  title: string;
  message: string;
  symbol: string | null;
};

function toCandidate(
  item: BackgroundIntelligenceItem,
): BackgroundIntelligenceNotificationCandidate {
  return {
    sourceItemId: item.id,
    type: "system",
    title: item.title,
    message: item.whyItMatters,
    symbol: item.symbol,
  };
}

/** Deduplicated (by source item id — each real signal/situation can only ever produce one candidate), order-preserving. */
export function deriveNotificationCandidates(
  items: BackgroundIntelligenceItem[],
): BackgroundIntelligenceNotificationCandidate[] {
  const seen = new Set<string>();
  const candidates: BackgroundIntelligenceNotificationCandidate[] = [];
  for (const item of items) {
    if (!isNotificationEligible(item)) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    candidates.push(toCandidate(item));
  }
  return candidates;
}
