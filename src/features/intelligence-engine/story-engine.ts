import type {
  IntelligenceSignal,
  IntelligenceStory,
  SignalEntity,
} from "@/features/intelligence-engine/types";

/**
 * Section 25 — signals are not stories. Groups related **active** signals
 * (suppressed ones are filtered out by the caller before this runs) into a
 * clearer user-level explanation, without merging genuinely unrelated
 * signals just to reduce count.
 *
 * Grouping key:
 * - `holding`/`watchlist-asset` signals about the same real symbol group
 *   together regardless of whether that symbol is currently held or
 *   watchlist-only (e.g. a Single Position Risk + Historical Volatility +
 *   Emerging Opportunity signal for the same ticker becomes one story).
 * - `market-index`/`session` signals all group into one "market context"
 *   story — this app's only real cross-symbol theme (no real sector-level
 *   breadth exists to group by, see the DATA AUDIT), the closest honest
 *   equivalent to section 25's "NVDA + AMD + TSM -> Technology Momentum"
 *   example.
 * - `category`/`portfolio` signals group by their entity label — this is
 *   what naturally merges Portfolio Health + Diversification (both label
 *   "Portfolio") into one story, while keeping each distinct Stress
 *   Exposure scenario (each has its own label) separate.
 */
function groupKey(signal: IntelligenceSignal): string {
  const { type, symbol, label } = signal.entity;
  if (type === "market-index" || type === "session") return "market-context";
  if (type === "holding" || type === "watchlist-asset") return `symbol:${symbol}`;
  return `${type}:${label}`;
}

function anchorEntity(signals: IntelligenceSignal[]): SignalEntity {
  return signals[0].entity;
}

function buildHeadline(groupKeyValue: string, signals: IntelligenceSignal[]): string {
  if (signals.length === 1) return signals[0].headline;
  if (groupKeyValue === "market-context") return "Market environment update";

  const entity = anchorEntity(signals);
  const label = entity.symbol ?? entity.label;
  return `${label}: ${signals.length} things worth knowing`;
}

const MAX_STORY_EVIDENCE = 6;

/**
 * Groups an already-filtered (active-only) signal list into stories, one per
 * `groupKey()` bucket. `signals` must already be sorted by `priority`
 * descending (see `service.ts`) — the highest-priority signal in each group
 * becomes that story's confidence/priority anchor, per section 25's own
 * "priority" field on `IntelligenceStory`.
 */
export function buildStories(signals: IntelligenceSignal[]): IntelligenceStory[] {
  const groups = new Map<string, IntelligenceSignal[]>();

  for (const signal of signals) {
    const key = groupKey(signal);
    const existing = groups.get(key);
    if (existing) {
      existing.push(signal);
    } else {
      groups.set(key, [signal]);
    }
  }

  const stories: IntelligenceStory[] = [];

  for (const [key, groupSignals] of groups) {
    const anchor = groupSignals[0];
    stories.push({
      id: `story:${key}`,
      headline: buildHeadline(key, groupSignals),
      summary: groupSignals.map((signal) => signal.description).join(" "),
      signalIds: groupSignals.map((signal) => signal.id),
      primaryEntity: anchorEntity(groupSignals),
      direction: anchor.direction,
      priority: anchor.priority,
      priorityBand: anchor.priorityBand,
      confidence: anchor.confidence,
      evidence: groupSignals.flatMap((signal) => signal.evidence).slice(0, MAX_STORY_EVIDENCE),
      createdAt: new Date().toISOString(),
    });
  }

  return stories.sort((a, b) => b.priority - a.priority);
}
