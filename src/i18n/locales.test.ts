import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, isSupportedLocale, localeFromAcceptLanguageHeader, SUPPORTED_LOCALES } from "@/i18n/locales";

describe("isSupportedLocale", () => {
  it("accepts every supported locale", () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(isSupportedLocale(locale)).toBe(true);
    }
  });

  it("rejects unsupported, null, undefined, and empty values", () => {
    expect(isSupportedLocale("fr")).toBe(false);
    expect(isSupportedLocale(null)).toBe(false);
    expect(isSupportedLocale(undefined)).toBe(false);
    expect(isSupportedLocale("")).toBe(false);
  });
});

describe("localeFromAcceptLanguageHeader", () => {
  it("returns null for a missing header", () => {
    expect(localeFromAcceptLanguageHeader(null)).toBeNull();
    expect(localeFromAcceptLanguageHeader(undefined)).toBeNull();
    expect(localeFromAcceptLanguageHeader("")).toBeNull();
  });

  it("picks the first supported locale in the browser's stated preference order", () => {
    expect(localeFromAcceptLanguageHeader("fr-FR,fr;q=0.9,tr;q=0.8,en;q=0.7")).toBe("tr");
  });

  it("matches on base language when a region subtag is present", () => {
    expect(localeFromAcceptLanguageHeader("tr-TR,tr;q=0.9")).toBe("tr");
  });

  it("falls back to null when nothing in the header is supported", () => {
    expect(localeFromAcceptLanguageHeader("fr-FR,de-DE;q=0.9")).toBeNull();
  });

  it("is case-insensitive", () => {
    expect(localeFromAcceptLanguageHeader("TR-TR,TR;q=0.9")).toBe("tr");
  });

  it("default locale is a supported locale", () => {
    expect(isSupportedLocale(DEFAULT_LOCALE)).toBe(true);
  });
});
