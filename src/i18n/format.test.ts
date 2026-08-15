import { describe, expect, it } from "vitest";
import {
  formatCurrencyForLocale,
  formatDateForLocale,
  formatNumberForLocale,
  formatPercentForLocale,
  formatTimeForLocale,
} from "@/i18n/format";

describe("formatCurrencyForLocale", () => {
  it("formats USD for English", () => {
    expect(formatCurrencyForLocale(1234.5, "en")).toBe("$1,234.50");
  });

  it("formats a currency for Turkish using Turkish digit grouping", () => {
    const result = formatCurrencyForLocale(1234.5, "tr", "USD");
    expect(result).toContain("1.234,50");
  });

  it("never alters the underlying numeric value across locales", () => {
    const en = formatCurrencyForLocale(1000, "en").replace(/[^\d]/g, "");
    const tr = formatCurrencyForLocale(1000, "tr").replace(/[^\d]/g, "");
    expect(en).toBe(tr);
  });
});

describe("formatPercentForLocale", () => {
  it("prefixes a plus sign for positive values", () => {
    expect(formatPercentForLocale(3.456, "en")).toBe("+3.46%");
  });

  it("does not add a plus sign for negative values", () => {
    expect(formatPercentForLocale(-3.456, "en")).toBe("-3.46%");
  });

  it("uses locale-specific decimal separator for Turkish", () => {
    expect(formatPercentForLocale(3.456, "tr")).toContain(",");
  });
});

describe("formatNumberForLocale", () => {
  it("formats large numbers with locale-specific grouping", () => {
    expect(formatNumberForLocale(1234567, "en")).toBe("1,234,567");
    expect(formatNumberForLocale(1234567, "tr")).toBe("1.234.567");
  });
});

describe("formatDateForLocale", () => {
  it("formats a date for both supported locales without throwing", () => {
    expect(() => formatDateForLocale("2026-08-15T00:00:00.000Z", "en")).not.toThrow();
    expect(() => formatDateForLocale("2026-08-15T00:00:00.000Z", "tr")).not.toThrow();
  });
});

describe("formatTimeForLocale", () => {
  it("formats a time for both supported locales without throwing", () => {
    expect(() => formatTimeForLocale("2026-08-15T14:30:00.000Z", "en", "UTC")).not.toThrow();
    expect(() => formatTimeForLocale("2026-08-15T14:30:00.000Z", "tr", "UTC")).not.toThrow();
  });
});
