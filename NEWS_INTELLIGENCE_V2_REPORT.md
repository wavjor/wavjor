# News Intelligence V2 — Final Report

## Summary

Turned raw headlines into decision-relevant context (WHAT HAPPENED → WHY IT
MATTERS → SOURCE) inside the existing Radar Intelligence Drawer and
Opportunity cards. Implemented as a **presentation + enrichment layer** over
the already-existing, already-mature `event-intelligence` /
`cause-attribution` pipeline — not a new domain built from scratch.

## Phase 1 audit — what already existed vs. what was built

A pre-implementation audit found that the domain modeling this task specified
(`NewsIntelligenceItem`-style event taxonomy, entity resolution, 48h
clustering/dedup, materiality, novelty, provenance, timing/temporal-fit
safety) was **already fully built and wired**:

| Concept in task spec | Already existed as | Status |
|---|---|---|
| Canonical news→event contract | `FinancialEvent` (`event-intelligence/types.ts`) | Reused, untouched |
| Event taxonomy / classification | `classifyHeadline()` (`event-intelligence/taxonomy.ts`) | Reused, untouched |
| Entity resolution (symbol/company match) | `resolveArticleEntities()` (`entity-resolution.ts`) | Reused, untouched |
| Dedup / multi-source clustering | `clusterArticles()`, 48h window (`dedup.ts`) | Reused, untouched |
| Materiality scoring | `estimateEventMateriality()` (`materiality.ts`) | Reused, untouched |
| Cause attribution / catalyst confirmation | `CauseSnapshot`/`CauseDriver`, `CONFIRMED_CATALYST`/`LIKELY_DRIVER`/`CONTRIBUTING_FACTORS`/`CAUSE_UNKNOWN` (`cause-attribution/`) | Reused, untouched |
| Timing / temporal-fit ("news after the move") | `timing`, `temporalFit` on `CauseDriver` | Reused, untouched |
| Provenance (LIVE/CACHED_LIVE/MOCK/FALLBACK) | `provenance`, `isSimulated` throughout | Reused, untouched |
| Neutral "what happened" framing (never the raw sensational headline) | **Did not exist** | **Built this phase** |
| "Why it matters" significance sentence | **Did not exist** | **Built this phase** |
| Data-quality/completeness signal for the UI | **Did not exist** | **Built this phase** |
| Original source link surfaced to the user | `CauseDriver.sourceUrl` existed but was never read by any presentation | **Wired this phase** |

This reframed the task: Phase 18 of the spec itself anticipates this
("News Intelligence is primarily: presentation + enrichment around canonical
evidence") — the fact pattern matched that branch, not the from-scratch
branch.

## What was built

**`src/features/background-intelligence/radar-intelligence-presentation.ts`**
- `DRIVER_WHAT_HAPPENED_PHRASE` / `DRIVER_WHY_MATTERS_PHRASE` — new
  `Record<CauseDriverType, string | null>` phrase tables, mirroring the
  file's existing `DRIVER_EVIDENCE_PHRASE` pattern. `UNKNOWN` maps to `null`
  in both (honest silence over a guess, Phase 39).
- `classifyNewsDataQuality()` → `NewsDataQuality = "COMPLETE" | "PARTIAL" | "MINIMAL"`,
  based on whether the primary driver has a headline and a source name
  (Phase 38).
- `buildCauseWhatHappened(record)` — neutral, deterministic sentence
  (`"${symbol} reported earnings results."`), **never** the source's own
  headline text. Returns `null` when there's no primary driver or its type
  has no phrase (Phase 6/24).
- `buildCauseWhyItMatters(record)` — deterministic significance sentence per
  driver type. Same honest-null conditions.
- `CausePresentation` extended (additive only) with `sourceUrl`,
  `whatHappened`, `whyItMatters`, `dataQuality`. Every pre-existing field
  (`summary`, `canonicalTitle`, `label`, `confidenceScore`, `source`,
  `publishedAt`) is byte-for-byte unchanged — verified by a dedicated
  backward-compatibility test.
- `buildCausePresentation()` wires all four new fields from the same
  already-computed `record.cause`/`primaryDriver` — no new data source, no
  new fetch.

**`src/components/dashboard/radar-intelligence-drawer.tsx`**
- Renamed the "Cause" section to "News / Catalyst". New rendering order:
  classification label → `whatHappened` (if present) → `whyItMatters` (if
  present) → `summary` (fallback, only shown when `whatHappened` is absent,
  so existing CAUSE_UNKNOWN honest-uncertainty copy still renders) → a
  MINIMAL-quality caveat sentence → source name + relative time + a real
  `<a href={sourceUrl}>Read original source</a>` link (accessible text, no
  "click here") → confidence score.

**`src/components/opportunities/opportunity-card.tsx`**
- The inline cause line now prefers `presentation.cause.whatHappened` over
  `presentation.cause.summary`, falling back to `summary` only when no
  driver-type phrase exists — so cards show the neutral framing instead of
  a possibly sensational raw headline, without changing behavior for
  CAUSE_UNKNOWN or driver-less situations.

**`src/features/background-intelligence/radar-intelligence-presentation.test.ts`**
- 9 new tests across two `describe` blocks covering: catalyst→neutral
  sentence (not the raw headline), honest null on no driver, honest null on
  `UNKNOWN` driver type, a non-catalyst technical driver still producing
  distinct honest wording, COMPLETE/PARTIAL/MINIMAL data-quality
  classification, real `sourceUrl` preserved end-to-end, `sourceUrl: null`
  never fabricated, `CAUSE_UNKNOWN`'s existing honest label unaffected, and
  full backward compatibility of the four pre-existing fields.

**`src/app/dev/radar-preview/fixtures.ts` + `page.tsx`** (Phase 56, dev-only)
- Added one new drawer scenario, `ACTION_FIRST_DRAWER_PRESENTATIONS.newsWithCatalyst`
  (AAPL, `CONFIRMED_CATALYST`, EARNINGS driver, real headline/sourceName/sourceUrl),
  built through the real unmodified `buildRadarIntelligencePresentation()` —
  rendered via the existing `DrawerPreview` wrapper as new scenario "F2" on
  `/dev/radar-preview`, so the full COMPLETE-quality News/Catalyst path
  (neutral sentence, why-it-matters sentence, live "Read original source"
  link) can be visually inspected.

## Data source honesty

- `CURRENT_NEWS_PROVIDER`: FMP, via `src/lib/news-data.ts` (unchanged).
- `AVAILABLE_SOURCE_FIELDS`: headline, source name, url, imageUrl,
  publishedAt, symbols. `FmpNewsEntry.text` exists on the wire type but is
  never read into `NewsItem` — confirmed no full article body reaches the
  app.
- `FULL_ARTICLE_AVAILABLE`: **NO**. No article body is fetched, stored, or
  reproduced anywhere in this change. `whatHappened`/`whyItMatters` are
  template sentences keyed off `driverType`, not summarized/paraphrased
  article text.
- `NEW_PROVIDER_CALLS`: **0**.
- `NEW_LLM_CALLS`: **0** (no `AiProvider` method touched; deterministic
  templating only).
- `MIGRATION`: none needed or created — no new tables/columns.

## Structural safety (verified)

- `git diff --stat` against every core-engine directory (`event-intelligence/`,
  `cause-attribution/`, `research-engine/`, `evidence-engine/`,
  `human-action-engine/`, `decision-tracking/`, `smart-alerts/`,
  `radar-engine/`, `lib/news-data.ts`, `ai-analysis/`) is **empty** — zero
  core policy/engine changes.
- No new `fetch(`, provider, or LLM call patterns introduced anywhere in the
  diff (grepped).
- `pnpm typecheck` — clean.
- `pnpm lint` — 0 errors, same 12 pre-existing unrelated warnings.
- `pnpm test` — 3148/3148 passing (282 files), including the 9 new tests.
- `pnpm build` — succeeds; `/dev/radar-preview` compiles as a static route.

## Known gaps (scoped out, documented rather than silently dropped)

- **Direct/indirect/sector asset-relation breakdown** (spec Phase 9/10):
  `CauseSnapshot` carries only the primary entity's driver, not a
  situation-level `affectedAssets[]` breakdown by relation type. Building
  true cross-asset attribution would need live `FinancialEvent` data, which
  is ephemeral (computed per-request, not persisted) — out of scope for a
  presentation-only phase.
- **Source-count / multi-publisher corroboration display** (Phase 21/22/42):
  `FinancialEvent.sourceCount`/`sourceFamilies` exist at build time but do
  not survive onto the persisted `CauseDriver` — showing "confirmed by N
  outlets" would need a schema change.
- **Smart Alert news-specific copy** (Phase 31): `DecisionTransition` has no
  family-level link back to "this transition was news-driven" specifically
  — consistent with the already-documented family-history gap from Position
  Protection V1.
- **Asset Detail's "Related news" panel and the `/news` route**: deliberately
  left unenriched. Both read `NewsItem[]` directly, not through the
  FinancialEvent/CauseAttribution pipeline, and the spec's own language
  permits the dedicated news-browsing surface to stay simple.

## Visual verification

- `DESKTOP_VISUAL` / `MOBILE_VISUAL`: **NOT_OBSERVED** — no browser tooling
  available in this session. Verified instead via: unit tests exercising the
  actual production functions directly, `pnpm build` compiling the real
  Drawer/Card components against the new fixture, and a dev-preview scenario
  ready for manual inspection at `/dev/radar-preview` (section "F2").

## Push status

**Not pushed**, per this task's explicit "Do NOT push" instruction. Commits
are local only.
