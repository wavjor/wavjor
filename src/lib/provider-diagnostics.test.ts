import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  classifyProviderFetchError,
  classifyProviderResponseStatus,
  logProviderFallback,
} from "@/lib/provider-diagnostics";

describe("classifyProviderResponseStatus", () => {
  it("401 classifies as auth", () => {
    expect(classifyProviderResponseStatus(401)).toBe("auth");
  });

  it("402 classifies as plan-restricted", () => {
    expect(classifyProviderResponseStatus(402)).toBe("plan-restricted");
  });

  it("403 classifies as plan-restricted", () => {
    expect(classifyProviderResponseStatus(403)).toBe("plan-restricted");
  });

  it("429 classifies as rate-limit", () => {
    expect(classifyProviderResponseStatus(429)).toBe("rate-limit");
  });

  it("an uncalled-out status (e.g. 404, 500) buckets to network, never throws", () => {
    expect(classifyProviderResponseStatus(404)).toBe("network");
    expect(classifyProviderResponseStatus(500)).toBe("network");
  });
});

describe("classifyProviderFetchError", () => {
  it("a TimeoutError classifies as timeout", () => {
    const error = new DOMException("The operation timed out.", "TimeoutError");
    expect(classifyProviderFetchError(error)).toBe("timeout");
  });

  it("an AbortError classifies as timeout", () => {
    const error = new DOMException("The operation was aborted.", "AbortError");
    expect(classifyProviderFetchError(error)).toBe("timeout");
  });

  it("a generic network error classifies as network", () => {
    expect(classifyProviderFetchError(new TypeError("fetch failed"))).toBe("network");
  });

  it("a non-Error thrown value classifies as network, never throws itself", () => {
    expect(classifyProviderFetchError("a string")).toBe("network");
    expect(classifyProviderFetchError(undefined)).toBe("network");
  });
});

describe("logProviderFallback", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("logs and returns a sanitized entry with every requested field", () => {
    const entry = logProviderFallback({
      provider: "fmp",
      endpointFamily: "quote",
      category: "plan-restricted",
      status: 402,
      symbol: "AAPL",
    });

    expect(entry).toEqual({
      provider: "fmp",
      endpointFamily: "quote",
      category: "plan-restricted",
      status: 402,
      symbol: "AAPL",
      timestamp: expect.any(String),
    });
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith("[provider-fallback]", entry);
  });

  it("status/symbol default to null when omitted (e.g. a network-level failure with no symbol context)", () => {
    const entry = logProviderFallback({
      provider: "fmp",
      endpointFamily: "most-actives",
      category: "network",
    });
    expect(entry.status).toBeNull();
    expect(entry.symbol).toBeNull();
  });

  it("never logs anything resembling an API key or secret value, no matter what's passed", () => {
    // Even a hostile/malformed symbol value must never appear as leaked secret material;
    // the log entry shape itself has no field for a key/token at all.
    const entry = logProviderFallback({
      provider: "fmp",
      endpointFamily: "quote",
      category: "auth",
      status: 401,
      symbol: "AAPL",
    });
    const serialized = JSON.stringify(entry);
    expect(Object.keys(entry).sort()).toEqual([
      "category",
      "endpointFamily",
      "provider",
      "status",
      "symbol",
      "timestamp",
    ]);
    expect(serialized).not.toMatch(/apikey|api_key|authorization|bearer/i);
  });
});
