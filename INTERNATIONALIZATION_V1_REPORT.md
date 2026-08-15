# Internationalization V1 — Phase 12 Report

## Scope delivered

Real i18n infrastructure — not a UI redesign, not a `[locale]` route-segment restructure (explicitly avoided per the "no navigation architecture change" constraint).

- **Library:** `next-intl@4.13.6`, cookie-based locale resolution (`wavjor-locale` cookie) — no URL segment, every existing route path is unchanged.
- **`src/i18n/locales.ts`** — single source of truth for `SUPPORTED_LOCALES = ["en", "tr"]`, `DEFAULT_LOCALE`, `isSupportedLocale`, `localeFromAcceptLanguageHeader` (RFC-shaped `Accept-Language` parsing, first supported tag wins in the browser's own stated order).
- **`src/i18n/request.ts`** — `getRequestConfig`: cookie → `Accept-Language` header → `DEFAULT_LOCALE` fallback chain, loads `messages/<locale>.json`.
- **`messages/en.json`** (canonical) / **`messages/tr.json`** — 5 namespaces: `common` (UI chrome strings), `humanAction` (all 8 `HumanAction` values), `glossary` (20 recurring financial/product terms), `riskAlignment`, `thesisState`. Turkish translations are meaning-focused, not literal (per standing instruction), e.g. "Consider buying" → "Almayı değerlendirin", "thesis" → "Tez", "drawdown" → "Düşüş", "deployable capital" → "Kullanılabilir sermaye".
- **`src/app/layout.tsx`** — `RootLayout` resolves the request's locale via `getLocale()`, sets `<html lang>`, wraps the tree in `NextIntlClientProvider` so client components can adopt translation hooks incrementally.
- **`src/i18n/format.ts`** — locale-aware `formatCurrencyForLocale`/`formatPercentForLocale`/`formatNumberForLocale`/`formatDateForLocale`/`formatTimeForLocale`. Deliberately additive and separate from `lib/utils.ts`'s existing `en-US`-pinned formatters, which are already shipped/tested everywhere and intentionally pinned for digit-grouping consistency unrelated to UI language — retrofitting them sitewide would be a much larger, riskier change than this phase's own scope. These new functions are what a future locale-aware surface should call.
- **`src/features/settings/actions.ts` + `schema.ts`** — `updateLocalePreference()` server action (Phase 12.7's "persist user locale preference"): validates against `SUPPORTED_LOCALES`, upserts `user_settings.locale`, and sets the resolution cookie in the same action so the new locale takes effect on the very next request without a DB round trip. Not yet wired to a Settings UI control — that's explicitly Phase 14's job (14.6).
- **`supabase/migrations/20260815010000_locale_preference.sql`** — additive: `alter table user_settings add column locale text not null default 'en' check (locale in ('en','tr'))`. Default preserves every existing row's current (English) behavior exactly.
- **`src/types/database.types.ts`** — hand-added `locale: LocaleDb` to `user_settings` Row/Insert/Update ahead of codegen, following this file's own established pattern for migrations awaiting a `supabase gen types` regen.

## Tests

+17 new tests: `src/i18n/locales.test.ts` (9 — supported-locale checks, Accept-Language parsing incl. case-insensitivity, region-subtag matching, no-match fallback), `src/i18n/format.test.ts` (8 — currency/percent/number/date/time formatting for both locales, explicit check that the underlying numeric value is identical across locales, only its textual presentation differs).

## Gates

- `tsc --noEmit`: clean.
- `eslint`: 0 new errors/warnings (12 pre-existing warnings, all unrelated files).
- `vitest run`: 3407/3407 passed (full suite, including the +17 new).
- `next build`: succeeds, all 33 routes generated, no new warnings.

## DEFERRED — migration not yet applied to production

`20260815010000_locale_preference.sql` exists in the repo and is committed, but **`supabase db push` against the live linked project (`tirgsclrmsififkhbtso`) was blocked by the Claude Code permission classifier** as a live production database write requiring explicit user confirmation (this is a stricter gate than the broader autonomy grant for code changes — it falls under "hard-to-reverse, affects shared production systems" in my own standing operating rules). I surfaced this to the user directly and am not retrying/working around it.

Practical consequence: `updateLocalePreference()` is built, gate-tested, and correct, but will return a Postgres error at runtime until the migration is applied (the column doesn't exist in prod yet). This is harmless today — the action has no caller yet (Phase 14 wires the Settings UI control that invokes it). The locale-resolution path itself (cookie → Accept-Language → default) works today with zero DB dependency, so `next-intl` is fully live in production the moment this deploys, independent of the migration.

**STOP_CONDITION: MISSING_CREDENTIAL / awaiting explicit user permission for a production DB write, not a missing credential per se — closest standing category is `DESTRUCTIVE_CHANGE_REQUIRED`'s spirit (any live prod schema write), even though the change itself is additive/safe.** Marked DEFERRED; all independent Phase 12 work completed and continuing to Phase 13.

## Status: PASS (migration application DEFERRED pending user go-ahead)
