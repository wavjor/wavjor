import { describe, expect, it } from "vitest";
import {
  isFredConfigured,
  parseFredObservations,
} from "@/features/macro-intelligence/fred-adapter";

/**
 * `fetchFredObservations`/`fetchAllFredSeries` are `server-only` and do
 * real network I/O — no dedicated test, same convention `lib/market-data.ts`'s
 * own fetch functions and `getCachedCompanyFundamentals()` follow. This
 * file covers everything network-free: raw-response parsing (the adapter's
 * normalization boundary) and the configuration check, both pure/deterministic.
 */

describe("isFredConfigured", () => {
  it("reflects whether FRED_API_KEY is actually set in this environment — never assumes true", () => {
    expect(isFredConfigured()).toBe(Boolean(process.env.FRED_API_KEY));
  });
});

describe("parseFredObservations", () => {
  it("parses well-formed observations into numeric values", () => {
    const result = parseFredObservations([
      { date: "2026-06-01", value: "5.33" },
      { date: "2026-07-01", value: "5.38" },
    ]);
    expect(result).toEqual([
      { date: "2026-06-01", value: 5.33 },
      { date: "2026-07-01", value: 5.38 },
    ]);
  });

  it("filters out FRED's own missing-value sentinel", () => {
    const result = parseFredObservations([
      { date: "2026-06-01", value: "." },
      { date: "2026-07-01", value: "5.38" },
    ]);
    expect(result).toEqual([{ date: "2026-07-01", value: 5.38 }]);
  });

  it("skips a non-numeric value without throwing", () => {
    const result = parseFredObservations([
      { date: "2026-06-01", value: "not-a-number" },
      { date: "2026-07-01", value: "5.38" },
    ]);
    expect(result).toEqual([{ date: "2026-07-01", value: 5.38 }]);
  });

  it("skips an entry missing a date or value field", () => {
    const result = parseFredObservations([
      { value: "5.38" },
      { date: "2026-07-01" },
      { date: "2026-08-01", value: "5.4" },
    ]);
    expect(result).toEqual([{ date: "2026-08-01", value: 5.4 }]);
  });

  it("always returns ascending-by-date order, regardless of input order", () => {
    const result = parseFredObservations([
      { date: "2026-08-01", value: "3" },
      { date: "2026-06-01", value: "1" },
      { date: "2026-07-01", value: "2" },
    ]);
    expect(result.map((observation) => observation.date)).toEqual([
      "2026-06-01",
      "2026-07-01",
      "2026-08-01",
    ]);
  });

  it("degrades a malformed/stale provider response shape to an empty array, never throws", () => {
    expect(parseFredObservations(null)).toEqual([]);
    expect(parseFredObservations(undefined)).toEqual([]);
    expect(parseFredObservations("not an array")).toEqual([]);
    expect(parseFredObservations({ observations: "wrong shape" })).toEqual([]);
    expect(parseFredObservations([null, 42, "string-entry"])).toEqual([]);
  });

  it("handles an empty array", () => {
    expect(parseFredObservations([])).toEqual([]);
  });
});
