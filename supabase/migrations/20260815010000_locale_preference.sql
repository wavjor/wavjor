-- Internationalization V1 (Phase 12.7) — persist the user's explicit
-- locale preference. Additive: default 'en' preserves every existing row's
-- current (English) behavior exactly. Mirrors `preferred_currency`'s own
-- pattern (a small closed check constraint, not a free-text column) —
-- `src/i18n/locales.ts`'s `SUPPORTED_LOCALES` is the single source of truth
-- this constraint must be kept in sync with.

alter table public.user_settings
  add column locale text not null default 'en' check (locale in ('en', 'tr'));

comment on column public.user_settings.locale is 'User-stated UI language preference (Phase 12/14). Browser Accept-Language only assists the first-run default (src/i18n/request.ts) — this column, once set, always wins.';
