import type { NewsItem } from "@/lib/news-data";
import type { ContentLevel, NormalizedNewsArticle } from "@/features/event-intelligence/types";

/**
 * Phase 5D — the ONE entry point news takes into `event-intelligence`.
 * Consumes only `lib/news-data.ts`'s app-level `NewsItem` contract (raw FMP
 * payloads stop at that module, same boundary the Research connectors
 * respect) and produces the minimum `NormalizedNewsArticle` this feature
 * needs. Pure — the caller supplies `now` so normalization is deterministic
 * and testable.
 */

const PLACEHOLDER_URL = "#";

/**
 * Approximate ISO timestamp from the news layer's pre-formatted
 * relative-time string ("3 hr ago", "Just now") — the only form
 * `NewsItem.publishedAt` exists in today. Same small parser the Research
 * Engine's normalizer and `personal-intelligence/service.ts`'s private
 * `estimateMinutesAgo` each carry (both private to their features — this
 * codebase's established pattern for this specific helper). Returns `null`
 * for an unparseable string, never a guessed date.
 */
export function estimateIsoFromRelativeTime(relative: string, now: Date): string | null {
  if (relative === "Just now") return now.toISOString();
  const match = /^(\d+)\s+(min|hr|day)s?\s+ago$/.exec(relative.trim());
  if (!match) return null;
  const value = Number(match[1]);
  const unitMs = match[2] === "min" ? 60_000 : match[2] === "hr" ? 3_600_000 : 86_400_000;
  return new Date(now.getTime() - value * unitMs).toISOString();
}

/**
 * Fail-closed simulation flag — identical rule to the Research news
 * connector's `provenanceForNewsItem()`: only an item with an EXPLICIT
 * `isMock === false` AND a real (non-placeholder) URL counts as live.
 * A malformed item is treated as simulated, never silently promoted.
 */
function isSimulatedNewsItem(item: NewsItem): boolean {
  const hasPlaceholderUrl = !item.url || item.url.trim() === PLACEHOLDER_URL;
  if (hasPlaceholderUrl) return true;
  return item.isMock !== false;
}

export function normalizeNewsItems(items: NewsItem[], now: Date): NormalizedNewsArticle[] {
  const seenIds = new Set<string>();
  const normalized: NormalizedNewsArticle[] = [];

  for (const item of items) {
    if (!item.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    const title = item.headline?.trim() ?? "";
    if (!title) continue;

    const hasPlaceholderUrl = !item.url || item.url.trim() === PLACEHOLDER_URL;
    const summary = item.summary?.trim() || null;
    const contentLevel: ContentLevel = summary ? "PROVIDER_SUMMARY" : "HEADLINE_ONLY";
    normalized.push({
      articleId: item.id,
      title,
      sourceFamily: item.source || "Unknown",
      url: hasPlaceholderUrl ? null : item.url,
      symbols: Array.from(
        new Set(
          (item.symbols ?? [])
            .map((symbol) => symbol.trim().toUpperCase())
            .filter((symbol) => symbol.length > 0),
        ),
      ),
      publishedAt: estimateIsoFromRelativeTime(item.publishedAt, now),
      isSimulated: isSimulatedNewsItem(item),
      summary,
      contentLevel,
    });
  }

  return normalized;
}
