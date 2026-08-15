import type { Locale } from "@/i18n/locales";

/**
 * Internationalization V1 (Phase 12.6) — locale-AWARE formatting,
 * deliberately ADDITIVE and separate from `lib/utils.ts`'s existing
 * `formatCurrency`/`formatPercent`/etc. Those are pinned to `"en-US"` on
 * purpose (digit-grouping consistency, unrelated to app language — see
 * their own doc comments) and are already used, and already tested,
 * throughout the app; retrofitting them to switch formatting per-user
 * would be a much larger, riskier, sitewide behavioral change than this
 * phase's own scope (build real i18n infrastructure, not silently change
 * already-shipped number presentation everywhere). These new functions are
 * the ones a future locale-aware surface should call instead — real,
 * tested, ready to adopt incrementally.
 *
 * Never alters the underlying financial value — only its textual
 * presentation (12.6's own explicit instruction).
 */

const INTL_LOCALE: Record<Locale, string> = {
  en: "en-US",
  tr: "tr-TR",
};

export function formatCurrencyForLocale(
  value: number,
  locale: Locale,
  currency: "USD" | "TRY" = "USD",
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 2,
    ...options,
  }).format(value);
}

export function formatPercentForLocale(value: number, locale: Locale): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${new Intl.NumberFormat(INTL_LOCALE[locale], {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format(value)}%`;
}

export function formatNumberForLocale(value: number, locale: Locale, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], options).format(value);
}

export function formatDateForLocale(isoString: string, locale: Locale, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    dateStyle: "medium",
    ...options,
  }).format(new Date(isoString));
}

export function formatTimeForLocale(isoString: string, locale: Locale, timeZone?: string): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    timeStyle: "short",
    timeZone,
  }).format(new Date(isoString));
}
