import { describe, expect, it } from "vitest";
import { normalizeCandidates } from "@/features/research-engine/normalizer";
import {
  buildRawEvidenceCandidate,
  buildResearchRequest,
} from "@/features/research-engine/test-fixtures";
import { buildResearchPlan } from "@/features/research-engine/planner";
import type { MarketDataEvidencePayload } from "@/features/research-engine/sources/connectors/market-data-connector";
import type { NewsEvidencePayload } from "@/features/research-engine/sources/connectors/news-connector";

const plan = buildResearchPlan(buildResearchRequest());

describe("normalizeCandidates — market-data", () => {
  const payload: MarketDataEvidencePayload = {
    symbol: "NVDA",
    name: "NVIDIA Corporation",
    price: 142.18,
    changePercent: 2.34,
    currency: "USD",
  };

  it("produces a real statement mentioning the symbol/price/change", () => {
    const candidate = buildRawEvidenceCandidate({
      sourceClass: "market-data",
      payload,
      provenanceStatus: "LIVE",
    });
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.statement).toContain("NVDA");
    expect(item.statement).toContain("142.18");
    expect(item.statement).toContain("2.34%");
  });

  it("copies provenanceStatus straight through from the candidate, never upgrading it", () => {
    const fallback = buildRawEvidenceCandidate({
      sourceClass: "market-data",
      payload,
      provenanceStatus: "FALLBACK",
    });
    const [item] = normalizeCandidates([fallback], plan);
    expect(item.provenanceStatus).toBe("FALLBACK");
  });

  it("carries the queried entity through as entityRefs, not a re-derived guess", () => {
    const entity = { type: "watchlist-asset" as const, symbol: "NVDA", label: "NVDA" };
    const candidate = buildRawEvidenceCandidate({ sourceClass: "market-data", payload, entity });
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.entityRefs).toEqual([entity]);
  });

  it("produces deterministic evidenceId/contentFingerprint for identical content", () => {
    const a = buildRawEvidenceCandidate({ sourceClass: "market-data", payload });
    const b = buildRawEvidenceCandidate({ sourceClass: "market-data", payload });
    const [itemA] = normalizeCandidates([a], plan);
    const [itemB] = normalizeCandidates([b], plan);
    expect(itemA.evidenceId).toBe(itemB.evidenceId);
    expect(itemA.contentFingerprint).toBe(itemB.contentFingerprint);
  });
});

describe("normalizeCandidates — news", () => {
  const payload: NewsEvidencePayload = {
    headline: "NVIDIA announces new AI chip",
    source: "Reuters",
    url: "https://reuters.com/article",
    publishedAt: "3 hr ago",
  };

  it("preserves real source/url/headline for a LIVE item", () => {
    const candidate = buildRawEvidenceCandidate({
      sourceClass: "high-quality-news",
      payload,
      provenanceStatus: "LIVE",
    });
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.sourceUrl).toBe("https://reuters.com/article");
    expect(item.title).toBe("NVIDIA announces new AI chip");
    expect(item.statement).toBe("NVIDIA announces new AI chip");
  });

  it("never carries the '#' placeholder through as a real sourceUrl, even if provenance says LIVE", () => {
    const candidate = buildRawEvidenceCandidate({
      sourceClass: "high-quality-news",
      payload: { ...payload, url: "#" },
      provenanceStatus: "LIVE",
    });
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.sourceUrl).toBeNull();
  });

  it("estimates an ISO publishedAt from the relative-time string", () => {
    const now = new Date();
    const candidate = buildRawEvidenceCandidate({
      sourceClass: "high-quality-news",
      payload: { ...payload, publishedAt: "3 hr ago" },
    });
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.publishedAt).not.toBeNull();
    const parsed = new Date(item.publishedAt as string).getTime();
    expect(Math.abs(now.getTime() - 3 * 3_600_000 - parsed)).toBeLessThan(5000);
  });

  it("returns null publishedAt (never a guess) for an unparseable relative-time string", () => {
    const candidate = buildRawEvidenceCandidate({
      sourceClass: "high-quality-news",
      payload: { ...payload, publishedAt: "sometime, maybe" },
    });
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.publishedAt).toBeNull();
  });

  it("copies MOCK provenance straight through, never upgrading it to LIVE", () => {
    const candidate = buildRawEvidenceCandidate({
      sourceClass: "high-quality-news",
      payload,
      provenanceStatus: "MOCK",
    });
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.provenanceStatus).toBe("MOCK");
  });
});

describe("normalizeCandidates — unrecognized source class", () => {
  it("degrades to an honest UNAVAILABLE item instead of throwing or guessing", () => {
    const candidate = buildRawEvidenceCandidate({
      sourceClass: "social-weak-signal",
      payload: { anything: "goes" },
    });
    expect(() => normalizeCandidates([candidate], plan)).not.toThrow();
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.provenanceStatus).toBe("UNAVAILABLE");
    expect(item.publishedAt).toBeNull();
  });
});

describe("normalizeCandidates — general", () => {
  it("returns [] for [] without throwing", () => {
    expect(normalizeCandidates([], plan)).toEqual([]);
  });

  it("never fabricates a field — nullable fields stay null when genuinely unavailable", () => {
    const candidate = buildRawEvidenceCandidate({
      sourceClass: "market-data",
      payload: { symbol: "AAPL", name: "Apple", price: 230, changePercent: 0, currency: "USD" },
    });
    const [item] = normalizeCandidates([candidate], plan);
    expect(item.sourceUrl).toBeNull();
  });
});
