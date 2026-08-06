import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    // Without this, Node's ICU renders non-USD currencies as a plain code
    // ("TRY 291.50") under the "en-US" locale instead of the symbol
    // ("₺291.50") — confirmed by testing directly, not assumed. USD's
    // narrow symbol is identical to its default ("$"), so this is a no-op
    // for every existing USD call site.
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 2,
    ...options,
  }).format(value);
}

export function formatPercent(value: number) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function formatCompactNumber(value: number) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

/** Locale-pinned digit-grouping for plain counts (e.g. employee counts) — same "en-US" pin as every other formatter here, instead of a bare `.toLocaleString()` left to the runtime's default locale. */
export function formatWholeNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

/** "3 hr ago" style label for `alert_rules.last_triggered_at` — no evaluation engine sets this yet, so this mostly exists for when one does. */
export function formatRelativeTime(isoString: string) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffMinutes = Math.round(diffMs / 60_000);
  if (diffMinutes < 1) return "Just now";
  if (diffMinutes < 60) return `${diffMinutes} min ago`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} hr ago`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays} day${diffDays === 1 ? "" : "s"} ago`;
}
