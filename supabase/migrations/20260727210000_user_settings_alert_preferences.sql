-- Adds granular alert-category preferences to user_settings — the original
-- migration only had two_factor_enabled/email_alerts_ai; the Security &
-- Notifications UI grew four more toggles (price/AI-signal/risk/news) since
-- then. A jsonb bag, not four more boolean columns, matching the flexible-
-- preferences style already used by system_settings.value in this schema —
-- avoids a migration every time a category is added/renamed.

alter table public.user_settings
  add column alert_preferences jsonb not null default '{"price": true, "ai-signal": true, "risk": true, "news": false}'::jsonb;

comment on column public.user_settings.alert_preferences is 'Keys match ALERT_TRIGGERS ids in security-preferences.tsx (price/ai-signal/risk/news) — free-form, not enum-constrained, so the UI can add categories without a migration.';
