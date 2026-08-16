/**
 * Internationalization V1 (Phase 12) — the ONE place the supported locale
 * set is declared. English is canonical/source; Turkish is the first real
 * translation. Deliberately a small, closed union (not a stringly-typed
 * value anywhere downstream) so an unsupported locale is a compile error,
 * never a silent runtime fallback to English text under a wrong label.
 */
export const SUPPORTED_LOCALES = ["en", "tr"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_COOKIE_NAME = "wavjor-locale";

/** Shared by every write site (`updateLocalePreference()`, the middleware's DB->cookie sync) so the cookie's lifetime/scoping can never drift between them. */
export const LOCALE_COOKIE_OPTIONS = { maxAge: 60 * 60 * 24 * 365, sameSite: "lax" as const, path: "/" };

export function isSupportedLocale(value: string | null | undefined): value is Locale {
  return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/**
 * First-run default only — deterministic, never a source of truth once a
 * user has an explicit preference (`resolveLocale()`'s own doc comment).
 * Parses the standard `Accept-Language` header format ("tr-TR,tr;q=0.9,en;q=0.8")
 * and returns the first supported locale found, in the browser's own stated
 * preference order.
 */
export function localeFromAcceptLanguageHeader(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const preferences = header
    .split(",")
    .map((part) => part.trim().split(";")[0]?.toLowerCase())
    .filter((tag): tag is string => Boolean(tag));
  for (const tag of preferences) {
    const base = tag.split("-")[0];
    if (isSupportedLocale(base)) return base;
  }
  return null;
}
