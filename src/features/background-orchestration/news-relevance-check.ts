import "server-only";
import { getNewsForSymbol } from "@/lib/news-data";
import { classifyHeadline } from "@/features/event-intelligence/taxonomy";
import { estimateEventMateriality } from "@/features/event-intelligence/materiality";

/**
 * Ultimate Pass Part 5 §10-14 — Closed-Market Non-Price Reevaluation, the
 * targeted, cheap, event-driven trigger. A THIRD independent reason to
 * warrant the heavy stack, additive to the price gate — same architectural
 * pattern as `protection-freshness.ts`'s Full Portfolio Protection V1
 * check (own bounded read, own fail-closed default, only invoked when it
 * could actually change the outcome).
 *
 * Deliberately NOT a new pipeline: reuses `getNewsForSymbol()` (the exact
 * function `/news` and `personal-intelligence` already call — same FMP
 * endpoint, same `FMP_REVALIDATE_SECONDS` cache, zero new provider
 * integration) and `event-intelligence`'s existing deterministic
 * `classifyHeadline()`/`estimateEventMateriality()` — zero new LLM calls,
 * zero new classification logic. This module's only original code is the
 * novelty/materiality GATE deciding whether any of that already-real
 * content is worth waking the heavy stack for.
 *
 * Bounded, cost-controlled by design:
 * - `symbols` is `job.symbols` — the SAME small, already-resolved tracked-
 *   symbol list ACQUIRE_CONTEXT already re-prices this tick, never a
 *   universe scan. Additionally capped at `MAX_SYMBOLS_PER_CHECK`.
 * - Novelty gate: an article is only a candidate if `publishedAt` is AFTER
 *   the previous CHEAP_WATCH snapshot's `capturedAt` — the same "since
 *   last time we actually looked" cursor the price gate already
 *   maintains, so this needs no new persisted cursor/table. A previously-
 *   seen article stops being a candidate on the very next cycle, which is
 *   what prevents "market closed + duplicate article -> no duplicate
 *   reevaluation".
 * - Materiality gate: only `HIGH` (single-article `sourceCount: 1`, so a
 *   HIGH read requires both a HIGH-base event type — GUIDANCE/M_AND_A/
 *   MANAGEMENT/REGULATION — AND non-LOW classification confidence;
 *   `estimateEventMateriality`'s own demotion rule already keeps a
 *   low-confidence read out of HIGH) triggers a reevaluation — the same
 *   "materiality must remain conservative, high importance is not
 *   automatically high materiality" instruction this pass was given.
 * - Fail-closed: a fetch/classification error for one symbol is logged and
 *   skipped, never thrown — one malformed article must never block
 *   checking the rest of this user's symbols or fail the job.
 */

export const MAX_SYMBOLS_PER_CHECK = 10;
/** Per-symbol news fetch size — small; only the most recent items can possibly be "new since last cycle" at a ~10-20 minute cadence. */
const NEWS_FETCH_LIMIT = 5;

export type NewsRelevanceExecutorResult = { relevant: boolean; reasons: string[] };

export async function checkNewsRelevanceForSymbols(params: {
  symbols: string[];
  /** The previous CHEAP_WATCH snapshot's `capturedAt` — `null` on a baseline (first-ever) evaluation, which honestly has no "since" bound and is treated as no-candidates rather than fabricating relevance from a symbol's entire news history. */
  previousSnapshotCapturedAt: string | null;
}): Promise<NewsRelevanceExecutorResult> {
  if (params.symbols.length === 0) {
    return { relevant: false, reasons: ["news-relevance:no-tracked-symbols"] };
  }
  if (!params.previousSnapshotCapturedAt) {
    return { relevant: false, reasons: ["news-relevance:baseline-no-since-bound"] };
  }
  const sinceMs = Date.parse(params.previousSnapshotCapturedAt);
  if (!Number.isFinite(sinceMs)) {
    return { relevant: false, reasons: ["news-relevance:unparseable-since-bound"] };
  }

  const symbols = params.symbols.slice(0, MAX_SYMBOLS_PER_CHECK);
  for (const symbol of symbols) {
    try {
      const articles = await getNewsForSymbol(symbol, NEWS_FETCH_LIMIT);
      for (const article of articles) {
        // Fail-closed: simulated/mock content can never trigger real
        // reevaluation work — the same discipline every other provenance
        // gate in this codebase already applies.
        if (article.isMock || !article.publishedAtIso) continue;
        const publishedMs = Date.parse(article.publishedAtIso);
        if (!Number.isFinite(publishedMs) || publishedMs <= sinceMs) continue;

        const classification = classifyHeadline(article.headline, article.summary);
        const materiality = estimateEventMateriality({
          eventType: classification.eventType,
          sourceCount: 1,
          classificationConfidence: classification.confidence,
        });
        if (materiality.materiality === "HIGH") {
          return {
            relevant: true,
            reasons: [
              `news-relevance:material-event:${symbol}`,
              `news-relevance:event-type=${classification.eventType}`,
            ],
          };
        }
      }
    } catch (error) {
      console.error(
        `[background-orchestration/news-relevance-check] news fetch/classification failed for ${symbol} — skipping this symbol, never blocking the job`,
        error,
      );
    }
  }
  return { relevant: false, reasons: ["news-relevance:no-material-news"] };
}
