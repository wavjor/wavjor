import { describe, expect, it } from "vitest";
import {
  buildOpportunitiesUrl,
  parseOpportunitiesUrlState,
} from "@/features/opportunities/url-params";

describe("parseOpportunitiesUrlState", () => {
  it("defaults to ALL/RANKING/no-filters/no-cursor for an empty search", () => {
    expect(parseOpportunitiesUrlState({})).toEqual({
      scope: "ALL",
      sort: "RANKING",
      thesis: null,
      action: null,
      risk: null,
      quality: null,
      cursor: null,
    });
  });

  it("parses every real scope/sort/filter value", () => {
    const state = parseOpportunitiesUrlState({
      scope: "broader",
      sort: "confidence",
      thesis: "confirming",
      action: "review-risk",
      risk: "not-aligned",
      quality: "high-quality",
      cursor: "radar:asset:AAPL",
    });
    expect(state).toEqual({
      scope: "BROADER",
      sort: "ACTION_CONFIDENCE",
      thesis: "CONFIRMING",
      action: "REVIEW_RISK",
      risk: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
      quality: "HIGH_QUALITY",
      cursor: "radar:asset:AAPL",
    });
  });

  it("an unrecognized/tampered value fails closed to the default, never throws", () => {
    const state = parseOpportunitiesUrlState({ scope: "not-a-real-scope", sort: "bogus" });
    expect(state.scope).toBe("ALL");
    expect(state.sort).toBe("RANKING");
  });
});

describe("buildOpportunitiesUrl", () => {
  const DEFAULT_STATE = parseOpportunitiesUrlState({});

  it("produces the bare route when every value is a default", () => {
    expect(buildOpportunitiesUrl(DEFAULT_STATE, {})).toBe("/opportunities");
  });

  it("encodes a scope change", () => {
    expect(buildOpportunitiesUrl(DEFAULT_STATE, { scope: "BROADER" })).toBe(
      "/opportunities?scope=broader",
    );
  });

  it("changing any field always drops cursor — filters/sort changes return to page 1", () => {
    const withCursor = parseOpportunitiesUrlState({ cursor: "radar:asset:AAPL" });
    const url = buildOpportunitiesUrl(withCursor, { sort: "SETUP_QUALITY" });
    expect(url).not.toContain("cursor=");
    expect(url).toContain("sort=setup");
  });

  it("round-trips through parse -> build -> parse", () => {
    const original = parseOpportunitiesUrlState({
      scope: "for-you",
      sort: "confirmation",
      thesis: "weakening",
      action: "monitor",
      risk: "unknown",
      quality: "exceptional",
    });
    const url = buildOpportunitiesUrl(DEFAULT_STATE, original);
    const params = Object.fromEntries(new URL(`http://x${url}`).searchParams);
    const reparsed = parseOpportunitiesUrlState(params);
    expect(reparsed).toEqual({ ...original, cursor: null });
  });
});
