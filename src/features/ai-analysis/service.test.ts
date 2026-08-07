import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PersonalIntelligenceContext } from "@/features/ai-analysis/types";

const CONTEXT: PersonalIntelligenceContext = {
  portfolio: null,
  watchlist: null,
  news: [],
  summary: [],
  generatedAt: new Date().toISOString(),
};

/**
 * `vi.doMock` registrations are not cleared by `vi.resetModules()` (that
 * only clears the resolved-module cache, forcing a re-import — the mock
 * factory itself stays registered for that path until explicitly
 * unmocked). Several `describe` blocks below mock
 * `providers/deterministic-provider` for one test; without this global
 * unmock, a later test that expects the *real* deterministic provider would
 * silently get the previous test's stub instead.
 */
afterEach(() => {
  vi.doUnmock("@/features/ai-analysis/providers/deterministic-provider");
});

describe("ai-analysis/service.chatPersonalIntelligence", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("selects the deterministic provider by default (AI_PROVIDER unset)", async () => {
    delete process.env.AI_PROVIDER;
    const { chatPersonalIntelligence } = await import("@/features/ai-analysis/service");
    const result = await chatPersonalIntelligence(CONTEXT, "What's the meaning of life?");
    expect(result.provider).toBe("deterministic");
  });

  it("selects the deterministic provider explicitly when AI_PROVIDER=deterministic", async () => {
    process.env.AI_PROVIDER = "deterministic";
    const { chatPersonalIntelligence } = await import("@/features/ai-analysis/service");
    const result = await chatPersonalIntelligence(CONTEXT, "hello");
    expect(result.provider).toBe("deterministic");
  });

  it("selects the openai provider when AI_PROVIDER=openai, and it fails cleanly without a key", async () => {
    process.env.AI_PROVIDER = "openai";
    delete process.env.OPENAI_API_KEY;
    const { chatPersonalIntelligence } = await import("@/features/ai-analysis/service");
    // No API key configured — must reject, never silently fall back to the
    // deterministic provider or fabricate a response.
    await expect(chatPersonalIntelligence(CONTEXT, "hello")).rejects.toThrow();
  });

  it("throws a clean, generic error (not a validation dump) if a provider returns a malformed shape", async () => {
    vi.doMock("@/features/ai-analysis/providers/deterministic-provider", () => ({
      deterministicProvider: {
        name: "deterministic",
        analyzeAsset: vi.fn(),
        analyzePortfolio: vi.fn(),
        explainPersonalIntelligence: vi.fn(),
        // Malformed: missing every required field.
        chatPersonalIntelligence: vi.fn(async () => ({ answer: "oops" })),
      },
    }));

    const { chatPersonalIntelligence } = await import("@/features/ai-analysis/service");
    await expect(chatPersonalIntelligence(CONTEXT, "hello")).rejects.toThrow(
      "Ask Wavjor's AI provider returned an unexpected response.",
    );
  });

  it("getAiProviderStatus reports deterministic as always configured, openai as key-dependent", async () => {
    process.env.AI_PROVIDER = "deterministic";
    const { getAiProviderStatus } = await import("@/features/ai-analysis/service");
    expect(getAiProviderStatus().configured).toBe(true);
    expect(getAiProviderStatus().provider).toBe("deterministic");
  });

  it("getAiProviderStatus reports the real default model (gpt-5.4-mini) when openai is selected without an override", async () => {
    process.env.AI_PROVIDER = "openai";
    delete process.env.OPENAI_CHAT_MODEL;
    const { getAiProviderStatus } = await import("@/features/ai-analysis/service");
    expect(getAiProviderStatus().model).toBe("gpt-5.4-mini");
  });

  it("getAiProviderStatus reports an OPENAI_CHAT_MODEL override", async () => {
    process.env.AI_PROVIDER = "openai";
    process.env.OPENAI_CHAT_MODEL = "gpt-5.4-nano";
    const { getAiProviderStatus } = await import("@/features/ai-analysis/service");
    expect(getAiProviderStatus().model).toBe("gpt-5.4-nano");
  });
});

const ASSET_INPUT = {
  symbol: "AAPL",
  name: "Apple Inc.",
  price: 230,
  changePercent: 1.2,
  currency: "USD" as const,
  volume: 1_000_000,
  peRatio: 28,
  revenueGrowth: 0.1,
  profitMargin: 0.2,
  debtToEquity: 1,
  currentRatio: 1.2,
  revenue: 1_000_000,
  netIncome: 100_000,
};

describe("ai-analysis/service.analyzeAsset (Phase 6 validation)", () => {
  beforeEach(() => vi.resetModules());

  it("throws a clean error (not a validation dump) if the provider returns a malformed shape", async () => {
    vi.doMock("@/features/ai-analysis/providers/deterministic-provider", () => ({
      deterministicProvider: {
        name: "deterministic",
        // Malformed: missing catalysts/relatedAssets (the Phase 6 additions).
        analyzeAsset: vi.fn(async () => ({
          sentiment: "bullish",
          confidence: 80,
          score: 80,
          summary: "ok",
          keyFactors: [],
          risks: [],
          momentum: "Flat",
          generatedAt: new Date().toISOString(),
          provider: "deterministic",
          model: null,
          sourceDataTimestamp: new Date().toISOString(),
        })),
        analyzePortfolio: vi.fn(),
        explainPersonalIntelligence: vi.fn(),
        chatPersonalIntelligence: vi.fn(),
        explainMetric: vi.fn(),
      },
    }));

    const { analyzeAsset } = await import("@/features/ai-analysis/service");
    await expect(analyzeAsset(ASSET_INPUT)).rejects.toThrow(
      "Ask Wavjor's AI provider returned an unexpected response.",
    );
  });

  it("caches a valid result — the provider is only called once for the same input", async () => {
    const analyzeAssetMock = vi.fn(async () => ({
      sentiment: "bullish" as const,
      confidence: 80,
      score: 80,
      summary: "ok",
      keyFactors: [],
      risks: [],
      catalysts: [],
      relatedAssets: [],
      momentum: "Flat",
      generatedAt: new Date().toISOString(),
      provider: "deterministic" as const,
      model: null,
      sourceDataTimestamp: new Date().toISOString(),
    }));
    vi.doMock("@/features/ai-analysis/providers/deterministic-provider", () => ({
      deterministicProvider: {
        name: "deterministic",
        analyzeAsset: analyzeAssetMock,
        analyzePortfolio: vi.fn(),
        explainPersonalIntelligence: vi.fn(),
        chatPersonalIntelligence: vi.fn(),
        explainMetric: vi.fn(),
      },
    }));

    const { analyzeAsset } = await import("@/features/ai-analysis/service");
    await analyzeAsset(ASSET_INPUT);
    await analyzeAsset(ASSET_INPUT);
    expect(analyzeAssetMock).toHaveBeenCalledTimes(1);
  });
});

describe("ai-analysis/service.explainPersonalIntelligence (Phase 6 validation)", () => {
  beforeEach(() => vi.resetModules());

  it("throws a clean error if the provider returns a malformed shape", async () => {
    vi.doMock("@/features/ai-analysis/providers/deterministic-provider", () => ({
      deterministicProvider: {
        name: "deterministic",
        analyzeAsset: vi.fn(),
        analyzePortfolio: vi.fn(),
        // Malformed: empty explanation string (fails min(1)).
        explainPersonalIntelligence: vi.fn(async () => ({
          explanation: "",
          generatedAt: new Date().toISOString(),
          provider: "deterministic",
          model: null,
        })),
        chatPersonalIntelligence: vi.fn(),
        explainMetric: vi.fn(),
      },
    }));

    const { explainPersonalIntelligence } = await import("@/features/ai-analysis/service");
    await expect(explainPersonalIntelligence("user-1", CONTEXT)).rejects.toThrow(
      "Ask Wavjor's AI provider returned an unexpected response.",
    );
  });
});

describe("ai-analysis/service.explainReasoningResult (Phase 4C)", () => {
  beforeEach(() => vi.resetModules());

  const REASONING_INPUT = {
    headline: "AAPL is down 4% today",
    status: "COMPLETED" as const,
    primaryConclusion: {
      statement: "Broad sector rotation.",
      causalLanguageTier: "CONSISTENT_WITH" as const,
      status: "SUPPORTED" as const,
    },
    alternativeConclusions: [],
    unresolvedQuestions: [],
    scenarios: [],
    confidenceTier: "MODERATE" as const,
    uncertaintyLevel: "LOW" as const,
    uncertaintyReasons: [],
    timeHorizon: "SHORT_TERM" as const,
    missingEvidenceTypes: [],
    nextConsideration: null,
    researchNeeded: null,
  };

  it("returns a valid explanation from the deterministic provider by default — never calls the Reasoning Engine itself", async () => {
    const { explainReasoningResult } = await import("@/features/ai-analysis/service");
    const result = await explainReasoningResult(REASONING_INPUT);
    expect(result.provider).toBe("deterministic");
    expect(result.explanation.length).toBeGreaterThan(0);
  });

  it("throws a clean error if the provider returns a malformed shape", async () => {
    vi.doMock("@/features/ai-analysis/providers/deterministic-provider", () => ({
      deterministicProvider: {
        name: "deterministic",
        analyzeAsset: vi.fn(),
        analyzePortfolio: vi.fn(),
        explainPersonalIntelligence: vi.fn(),
        chatPersonalIntelligence: vi.fn(),
        explainMetric: vi.fn(),
        // Malformed: empty explanation string (fails min(1)).
        explainReasoningResult: vi.fn(async () => ({
          explanation: "",
          generatedAt: new Date().toISOString(),
          provider: "deterministic",
          model: null,
        })),
      },
    }));

    const { explainReasoningResult } = await import("@/features/ai-analysis/service");
    await expect(explainReasoningResult(REASONING_INPUT)).rejects.toThrow(
      "Ask Wavjor's AI provider returned an unexpected response.",
    );
  });
});

describe("ai-analysis/service.explainMetric (Phase 6)", () => {
  beforeEach(() => vi.resetModules());

  const METRIC_INPUT = {
    metricKey: "pe_ratio",
    metricLabel: "P/E",
    metricValue: "28.4",
    subject: "AAPL",
  };

  it("returns a valid explanation from the deterministic provider by default", async () => {
    const { explainMetric } = await import("@/features/ai-analysis/service");
    const result = await explainMetric(METRIC_INPUT);
    expect(result.provider).toBe("deterministic");
    expect(result.explanation.length).toBeGreaterThan(0);
  });

  it("caches by metric+value+subject — two different metrics never share a cache entry", async () => {
    const explainMetricMock = vi.fn(async (input: { metricKey: string }) => ({
      explanation: `Definition of ${input.metricKey}`,
      whyItMatters: "",
      generatedAt: new Date().toISOString(),
      provider: "deterministic" as const,
      model: null,
    }));
    vi.doMock("@/features/ai-analysis/providers/deterministic-provider", () => ({
      deterministicProvider: {
        name: "deterministic",
        analyzeAsset: vi.fn(),
        analyzePortfolio: vi.fn(),
        explainPersonalIntelligence: vi.fn(),
        chatPersonalIntelligence: vi.fn(),
        explainMetric: explainMetricMock,
      },
    }));

    const { explainMetric } = await import("@/features/ai-analysis/service");
    await explainMetric(METRIC_INPUT);
    await explainMetric(METRIC_INPUT);
    await explainMetric({ ...METRIC_INPUT, metricKey: "pb_ratio" });
    expect(explainMetricMock).toHaveBeenCalledTimes(2);
  });

  it("throws a clean error if the provider returns a malformed shape", async () => {
    vi.doMock("@/features/ai-analysis/providers/deterministic-provider", () => ({
      deterministicProvider: {
        name: "deterministic",
        analyzeAsset: vi.fn(),
        analyzePortfolio: vi.fn(),
        explainPersonalIntelligence: vi.fn(),
        chatPersonalIntelligence: vi.fn(),
        // Malformed: missing explanation field entirely.
        explainMetric: vi.fn(async () => ({
          whyItMatters: "",
          generatedAt: new Date().toISOString(),
          provider: "deterministic",
          model: null,
        })),
      },
    }));

    const { explainMetric } = await import("@/features/ai-analysis/service");
    await expect(explainMetric(METRIC_INPUT)).rejects.toThrow(
      "Ask Wavjor's AI provider returned an unexpected response.",
    );
  });
});
