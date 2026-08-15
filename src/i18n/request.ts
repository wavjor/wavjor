import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE_NAME, isSupportedLocale, localeFromAcceptLanguageHeader } from "@/i18n/locales";

/**
 * Internationalization V1 (Phase 12) — locale resolution, cookie-based (no
 * `[locale]` URL segment — every route keeps its exact current path).
 * Priority, matching 12.7's own instruction ("Browser locale may assist
 * first-run default but user preference wins"):
 *   1. `wavjor-locale` cookie — set once the user has an explicit
 *      preference (`features/settings/locale.ts`'s `setLocalePreference`,
 *      wired in Phase 14), or on first visit from step 2 below.
 *   2. `Accept-Language` header — first-run default only.
 *   3. `DEFAULT_LOCALE` ("en") — the final, deterministic fallback.
 * Never throws, never produces an unsupported locale.
 */
export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value;

  let locale = isSupportedLocale(cookieLocale) ? cookieLocale : null;

  if (!locale) {
    const headerStore = await headers();
    locale = localeFromAcceptLanguageHeader(headerStore.get("accept-language"));
  }

  locale ??= DEFAULT_LOCALE;

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
