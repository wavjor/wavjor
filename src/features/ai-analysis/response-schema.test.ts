import { describe, expect, it } from "vitest";
import {
  aiAnalysisResultSchema,
  aiChatResponseSchema,
  aiExplanationSchema,
  aiMetricExplanationSchema,
  openAiAnalysisModelOutputSchema,
  openAiChatModelOutputSchema,
  openAiExplanationModelOutputSchema,
  openAiMetricExplainModelOutputSchema,
} from "@/features/ai-analysis/response-schema";

describe("aiChatResponseSchema", () => {
  const valid = {
    answer: "Your portfolio is up 2% today.",
    keyPoints: ["Point one."],
    relatedAssets: ["AAPL"],
    warnings: ["Not financial advice."],
    confidence: 80,
    generatedAt: new Date().toISOString(),
    provider: "deterministic" as const,
    model: null,
  };

  it("accepts a well-formed response", () => {
    const result = aiChatResponseSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("rejects an empty answer", () => {
    const result = aiChatResponseSchema.safeParse({ ...valid, answer: "" });
    expect(result.success).toBe(false);
  });

  it("rejects confidence outside 0-100", () => {
    expect(aiChatResponseSchema.safeParse({ ...valid, confidence: 150 }).success).toBe(false);
    expect(aiChatResponseSchema.safeParse({ ...valid, confidence: -1 }).success).toBe(false);
  });

  it("rejects more than 5 key points", () => {
    const result = aiChatResponseSchema.safeParse({
      ...valid,
      keyPoints: Array.from({ length: 6 }, (_, i) => `point ${i}`),
    });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown provider name", () => {
    const result = aiChatResponseSchema.safeParse({ ...valid, provider: "anthropic" });
    expect(result.success).toBe(false);
  });

  it("rejects a missing confidence field (malformed provider output)", () => {
    const withoutConfidence: Partial<typeof valid> = { ...valid };
    delete withoutConfidence.confidence;
    const result = aiChatResponseSchema.safeParse(withoutConfidence);
    expect(result.success).toBe(false);
  });
});

describe("openAiChatModelOutputSchema", () => {
  it("accepts the snake_case shape the model is instructed to return", () => {
    const result = openAiChatModelOutputSchema.safeParse({
      answer: "Analysis based on your data.",
      key_points: ["A", "B"],
      related_assets: ["NVDA"],
      warnings: ["Not financial advice."],
      confidence: 70,
    });
    expect(result.success).toBe(true);
  });

  it("defaults missing array fields to empty arrays rather than failing", () => {
    const result = openAiChatModelOutputSchema.safeParse({
      answer: "Analysis based on your data.",
      confidence: 50,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.key_points).toEqual([]);
      expect(result.data.related_assets).toEqual([]);
      expect(result.data.warnings).toEqual([]);
    }
  });

  it("rejects a non-numeric confidence (a plausible malformed-model-output case)", () => {
    const result = openAiChatModelOutputSchema.safeParse({
      answer: "Analysis.",
      confidence: "high",
    });
    expect(result.success).toBe(false);
  });
});

describe("aiAnalysisResultSchema (Phase 6 — Asset/Portfolio AI Analysis)", () => {
  const valid = {
    sentiment: "bullish" as const,
    confidence: 80,
    score: 75,
    summary: "AAPL is up today on strong earnings.",
    keyFactors: ["Revenue beat expectations."],
    risks: ["Elevated volatility."],
    catalysts: ["Momentum could continue."],
    relatedAssets: ["AAPL"],
    momentum: "Strong move",
    generatedAt: new Date().toISOString(),
    provider: "openai" as const,
    model: "gpt-5.4-mini",
    sourceDataTimestamp: new Date().toISOString(),
  };

  it("accepts a well-formed result", () => {
    expect(aiAnalysisResultSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects an invalid sentiment", () => {
    expect(aiAnalysisResultSchema.safeParse({ ...valid, sentiment: "euphoric" }).success).toBe(
      false,
    );
  });

  it("rejects score/confidence outside 0-100", () => {
    expect(aiAnalysisResultSchema.safeParse({ ...valid, score: 101 }).success).toBe(false);
    expect(aiAnalysisResultSchema.safeParse({ ...valid, confidence: -5 }).success).toBe(false);
  });

  it("rejects a missing catalysts/relatedAssets field (the Phase 6 additions)", () => {
    const withoutCatalysts: Partial<typeof valid> = { ...valid };
    delete withoutCatalysts.catalysts;
    expect(aiAnalysisResultSchema.safeParse(withoutCatalysts).success).toBe(false);

    const withoutRelated: Partial<typeof valid> = { ...valid };
    delete withoutRelated.relatedAssets;
    expect(aiAnalysisResultSchema.safeParse(withoutRelated).success).toBe(false);
  });

  it("accepts empty catalysts/relatedAssets — honest absence, not a validation failure", () => {
    const result = aiAnalysisResultSchema.safeParse({ ...valid, catalysts: [], relatedAssets: [] });
    expect(result.success).toBe(true);
  });
});

describe("openAiAnalysisModelOutputSchema", () => {
  it("accepts the snake_case shape and defaults missing arrays to empty", () => {
    const result = openAiAnalysisModelOutputSchema.safeParse({
      sentiment: "neutral",
      confidence: 60,
      score: 60,
      summary: "Flat trading day.",
      momentum: "Flat / range-bound",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.key_factors).toEqual([]);
      expect(result.data.catalysts).toEqual([]);
      expect(result.data.related_assets).toEqual([]);
    }
  });

  it("rejects a missing required field (summary)", () => {
    const result = openAiAnalysisModelOutputSchema.safeParse({
      sentiment: "neutral",
      confidence: 60,
      score: 60,
      momentum: "Flat",
    });
    expect(result.success).toBe(false);
  });
});

describe("aiExplanationSchema (Personal Intelligence / AI Briefing)", () => {
  it("accepts a well-formed explanation", () => {
    const result = aiExplanationSchema.safeParse({
      explanation: "Your portfolio is concentrated in BTC.",
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects an empty explanation", () => {
    const result = aiExplanationSchema.safeParse({
      explanation: "",
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    });
    expect(result.success).toBe(false);
  });
});

describe("openAiExplanationModelOutputSchema", () => {
  it("rejects a response with no explanation field", () => {
    expect(openAiExplanationModelOutputSchema.safeParse({}).success).toBe(false);
  });
});

describe("aiMetricExplanationSchema (AI Explain)", () => {
  const valid = {
    explanation: "P/E compares price to earnings.",
    whyItMatters: "For AAPL, P/E is currently 28.4.",
    generatedAt: new Date().toISOString(),
    provider: "deterministic" as const,
    model: null,
  };

  it("accepts a well-formed explanation", () => {
    expect(aiMetricExplanationSchema.safeParse(valid).success).toBe(true);
  });

  it("allows an empty whyItMatters — honest absence of extra context, not malformed", () => {
    expect(aiMetricExplanationSchema.safeParse({ ...valid, whyItMatters: "" }).success).toBe(true);
  });

  it("rejects an empty explanation (the definition itself must not be blank)", () => {
    expect(aiMetricExplanationSchema.safeParse({ ...valid, explanation: "" }).success).toBe(false);
  });
});

describe("openAiMetricExplainModelOutputSchema", () => {
  it("defaults why_it_matters to an empty string when omitted", () => {
    const result = openAiMetricExplainModelOutputSchema.safeParse({
      explanation: "P/E compares price to earnings.",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.why_it_matters).toBe("");
    }
  });
});
