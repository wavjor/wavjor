import type { VariantProps } from "class-variance-authority";
import type { badgeVariants } from "@/components/ui/badge";
import { THESIS_STATE_LABEL } from "@/features/background-intelligence/presentation";
import type {
  BackgroundIntelligenceAttentionClass,
  BackgroundIntelligenceConfidenceLabel,
  BackgroundIntelligenceItem,
  BackgroundIntelligenceNovelty,
  BackgroundMonitoringCoverage,
  CoverageState,
} from "@/features/background-intelligence/types";

/**
 * Pure presentation logic for the "While You Were Away" timeline, extracted
 * out of `while-you-were-away.tsx` so it's directly unit-testable without a
 * component-rendering stack — this codebase's established pattern for
 * Dashboard UI logic (see `wavjor-watching-helpers.ts`). Everything here
 * reads already-computed `BackgroundIntelligenceItem`/
 * `BackgroundMonitoringStatus` fields only — no new computation, no new
 * trust decision, no raw internal id ever surfaced as display text.
 */

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

// ---------------------------------------------------------------------------
// The acknowledgement contract
// ---------------------------------------------------------------------------

/**
 * The ONE list `while-you-were-away.tsx` must both render AND pass to
 * `<WhileYouWereAwayAcknowledge items={...} />` — currently a pure identity
 * (this section's item cap already happens once, in
 * `background-intelligence/service.ts`'s `MAX_WHILE_YOU_WERE_AWAY`, before
 * this component ever sees the array). Exists as a named, tested function
 * — rather than every call site just reusing the `items` prop by
 * convention — specifically so a future change that needs to limit
 * displayed items has exactly one place to do it, and doing it here
 * automatically keeps the rendered list and the acknowledged list in sync.
 * Never slice/filter `items` anywhere else in this component's render path.
 */
export function resolveTimelineItems(
  items: BackgroundIntelligenceItem[],
): BackgroundIntelligenceItem[] {
  return items;
}

// ---------------------------------------------------------------------------
// Time formatting
// ---------------------------------------------------------------------------

const CLOCK_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

/** A real wall-clock time for `item.observedAt` (e.g. "11:10 PM") — the timeline's own timestamp column, distinct from `formatRelativeTime`'s "4 min ago" used by the monitoring-proof footer below it. */
export function formatClockTime(isoString: string): string {
  return CLOCK_TIME_FORMATTER.format(new Date(isoString));
}

// ---------------------------------------------------------------------------
// Attention / novelty / confidence vocabulary — deterministic Record lookups
// ---------------------------------------------------------------------------

export const ATTENTION_BADGE_VARIANT: Record<BackgroundIntelligenceAttentionClass, BadgeVariant> = {
  CRITICAL: "destructive",
  ATTENTION: "loss",
  NOTABLE: "signal",
  WATCHING: "outline",
  BACKGROUND_ONLY: "outline",
};

export const ATTENTION_LABEL: Record<BackgroundIntelligenceAttentionClass, string> = {
  CRITICAL: "Needs attention",
  ATTENTION: "Worth a look",
  NOTABLE: "Notable",
  WATCHING: "Watching",
  BACKGROUND_ONLY: "Background",
};

/**
 * "While You Were Away" only ever contains CRITICAL/ATTENTION/NOTABLE items
 * (`service.ts`'s own filter) — CRITICAL/ATTENTION get the timeline's
 * stronger visual treatment (bolder headline, larger/brighter status dot);
 * NOTABLE stays quiet (regular weight, smaller/dimmer dot). A fixed,
 * exhaustive `Record` so this can never silently drift as attention classes
 * change — WATCHING/BACKGROUND_ONLY are included only so the type stays a
 * total function; neither ever reaches this component in practice.
 */
export const ATTENTION_EMPHASIS: Record<BackgroundIntelligenceAttentionClass, "strong" | "quiet"> =
  {
    CRITICAL: "strong",
    ATTENTION: "strong",
    NOTABLE: "quiet",
    WATCHING: "quiet",
    BACKGROUND_ONLY: "quiet",
  };

/** "What kind of change was this?" — real engine-truth novelty, never a fabricated "from state -> to state" (the item contract only ever exposes the resulting state, see `title`/`summary`). "Update" is the honest, generic label for `UNCHANGED` (this item is here because it's new to THIS user's last visit, per `isNewSinceLastVisit`, even when engine-truth novelty itself didn't just change). */
export const NOVELTY_LABEL: Record<BackgroundIntelligenceNovelty, string> = {
  NEW: "New",
  MATERIAL_CHANGE: "Changed",
  CONFIRMING: "Confirming",
  UNCHANGED: "Update",
};

export const CONFIDENCE_LABEL_TEXT: Record<BackgroundIntelligenceConfidenceLabel, string> = {
  HIGH: "High confidence",
  MODERATE: "Moderate confidence",
  LOW: "Low confidence",
  INSUFFICIENT: "Not yet enough evidence to be confident",
};

// ---------------------------------------------------------------------------
// One timeline row's display content — everything the JSX needs, nothing it doesn't
// ---------------------------------------------------------------------------

export type TimelineRow = {
  /** Stable React `key` only — never rendered as visible text. */
  id: string;
  time: string;
  headline: string;
  detail: string;
  whyItMatters: string;
  trustCaveat: string | null;
  confidenceLabel: string;
  noveltyLabel: string;
  /**
   * Final Production Wiring Phase — honest "EARLY_SETUP → CONFIRMING"
   * wording, built ONLY from `BackgroundIntelligenceItem.thesisState`/
   * `.previousThesisState` (itself sourced from
   * `ThesisSnapshot.previousState` — a real persisted prior state, never an
   * inferred one). `null` whenever there's no real prior state to report
   * (no thesis, no previous state, or the state didn't actually change) —
   * the row's existing `headline`/`noveltyLabel` wording already covers
   * that case, so no fallback text is needed here.
   */
  thesisTransitionLabel: string | null;
  attentionClass: BackgroundIntelligenceAttentionClass;
  attentionLabel: string;
  badgeVariant: BadgeVariant;
  emphasis: "strong" | "quiet";
  symbol: string | null;
  href: string | null;
};

function thesisTransitionLabelFor(item: BackgroundIntelligenceItem): string | null {
  if (!item.thesisState || !item.previousThesisState) return null;
  if (item.previousThesisState === item.thesisState) return null;
  return `${THESIS_STATE_LABEL[item.previousThesisState]} → ${THESIS_STATE_LABEL[item.thesisState]}`;
}

/** Maps one real `BackgroundIntelligenceItem` to exactly what the timeline row renders — a pure, total function, never dropping `trustCaveat` (a simulated/low-evidence item's caveat is always carried through, never silently upgraded to look fully trustworthy). */
export function buildTimelineRow(item: BackgroundIntelligenceItem): TimelineRow {
  return {
    id: item.id,
    time: formatClockTime(item.observedAt),
    headline: item.title,
    detail: item.summary,
    whyItMatters: item.whyItMatters,
    trustCaveat: item.trustCaveat,
    confidenceLabel: CONFIDENCE_LABEL_TEXT[item.confidenceLabel],
    noveltyLabel: NOVELTY_LABEL[item.novelty],
    thesisTransitionLabel: thesisTransitionLabelFor(item),
    attentionClass: item.attentionClass,
    attentionLabel: ATTENTION_LABEL[item.attentionClass],
    badgeVariant: ATTENTION_BADGE_VARIANT[item.attentionClass],
    emphasis: ATTENTION_EMPHASIS[item.attentionClass],
    symbol: item.symbol,
    href: item.href,
  };
}

// ---------------------------------------------------------------------------
// Coverage footer
// ---------------------------------------------------------------------------

/** Product-language coverage rows, in a fixed display order — never a raw provider name/HTTP status, per Phase 5. */
export const COVERAGE_ROWS: { key: keyof BackgroundMonitoringCoverage; label: string }[] = [
  { key: "marketData", label: "Market data" },
  { key: "fundamentals", label: "Fundamentals" },
  { key: "newsEvents", label: "News & events" },
];

export const COVERAGE_STATE_TEXT: Record<CoverageState, string> = {
  AVAILABLE: "Available",
  LIMITED: "Limited",
  UNAVAILABLE: "Unavailable",
  NOT_APPLICABLE: "Not applicable",
};
