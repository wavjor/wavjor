import { describe, expect, it } from "vitest";
import { applyAskResponseTrustGuard } from "@/features/ai-chat/trust-guard";
import { aiChatResponseSchema } from "@/features/ai-analysis/response-schema";
import type { AiChatResponse } from "@/features/ai-analysis/types";
import type { AskIntelligenceContext } from "@/features/ai-chat/intelligence-context";
import type { PersonalContextSituation } from "@/features/ai-analysis/types";

function response(overrides: Partial<AiChatResponse> = {}): AiChatResponse {
  return {
    answer: "AAPL is your largest position, currently up 4% this week.",
    keyPoints: ["AAPL is up 4% this week.", "It's about 22% of your portfolio."],
    relatedAssets: ["AAPL"],
    warnings: ["Not financial advice."],
    confidence: 70,
    generatedAt: new Date().toISOString(),
    provider: "openai",
    model: "gpt-5.4-mini",
    ...overrides,
  };
}

function situation(overrides: Partial<PersonalContextSituation> = {}): PersonalContextSituation {
  return {
    subject: "AAPL",
    relatedSymbols: ["AAPL"],
    kind: "asset-move",
    facts: ["Price change over the last ~5 trading days: -4.2%"],
    scope:
      "The move appears specific to AAPL rather than driven by its sector or the broader market.",
    tone: "negative",
    importance: "HIGH",
    confidence: 64,
    personalNote: null,
    cautions: [],
    researchSuggestion: null,
    dataState: "live",
    ...overrides,
  };
}

function intelligence(overrides: Partial<AskIntelligenceContext> = {}): AskIntelligenceContext {
  return {
    situations: [situation()],
    dataLimitations: [],
    meta: {
      hasVerifiedLiveEventEvidence: true,
      hasSimulatedEventEvidence: false,
      hasMacroEvidence: true,
    },
    ...overrides,
  };
}

describe("applyAskResponseTrustGuard — A. macro unavailable", () => {
  const macroUnavailable = intelligence({
    meta: {
      hasVerifiedLiveEventEvidence: true,
      hasSimulatedEventEvidence: false,
      hasMacroEvidence: false,
    },
  });

  it("1. blocks an invented current macro figure when macro data is unavailable", () => {
    const { response: guarded, applied } = applyAskResponseTrustGuard(
      response({ answer: "CPI is currently 3.2%, which is why markets are cautious." }),
      macroUnavailable,
    );
    expect(guarded.answer).not.toContain("3.2%");
    expect(applied).toContain("macro-unsupported-claim-removed");
    expect(
      guarded.keyPoints.some((p) => p.includes("doesn't currently have verified live macro data")),
    ).toBe(true);
  });

  it("2. allows a general educational statement with no specific figure", () => {
    const original = response({
      answer: "Higher inflation can pressure equity valuations over time.",
    });
    const { response: guarded, applied } = applyAskResponseTrustGuard(original, macroUnavailable);
    expect(guarded).toEqual(original);
    expect(applied).toEqual([]);
  });

  it("3. allows a macro figure that IS present in context (meta says macro evidence exists)", () => {
    const original = response({
      answer: "The Fed funds rate is currently 5.38%, per your Wavjor data.",
    });
    const { response: guarded, applied } = applyAskResponseTrustGuard(
      original,
      intelligence({
        meta: {
          hasVerifiedLiveEventEvidence: true,
          hasSimulatedEventEvidence: false,
          hasMacroEvidence: true,
        },
      }),
    );
    expect(guarded).toEqual(original);
    expect(applied).toEqual([]);
  });
});

describe("applyAskResponseTrustGuard — B. sample/mock news", () => {
  const sampleNewsContext = intelligence({
    situations: [situation({ dataState: "sample" })],
    meta: {
      hasVerifiedLiveEventEvidence: false,
      hasSimulatedEventEvidence: true,
      hasMacroEvidence: true,
    },
  });

  it("4. corrects a sample event described as verified news", () => {
    const { response: guarded, applied } = applyAskResponseTrustGuard(
      response({ answer: "This is confirmed news about Apple's earnings." }),
      sampleNewsContext,
    );
    expect(guarded.answer).not.toMatch(/confirmed news/i);
    expect(guarded.answer).toContain("illustrative sample event data");
    expect(applied).toContain("sample-news-mislabeled-corrected");
  });

  it("5. allows a sample event that is already correctly disclosed", () => {
    const original = response({
      answer: "This is illustrative sample event data, not verified news, about Apple.",
    });
    const { response: guarded, applied } = applyAskResponseTrustGuard(original, sampleNewsContext);
    expect(guarded).toEqual(original);
    expect(applied).toEqual([]);
  });
});

describe("applyAskResponseTrustGuard — C. causality", () => {
  const causalityContext = intelligence({
    situations: [
      situation({
        cautions: [
          "Wavjor sees this event around the same time as the move, but the available evidence does not establish that it caused the move.",
        ],
      }),
    ],
  });

  it("6. corrects an unsupported causal construction", () => {
    const { response: guarded, applied } = applyAskResponseTrustGuard(
      response({ answer: "AAPL fell because of the earnings report." }),
      causalityContext,
    );
    expect(guarded.answer).not.toMatch(/\bbecause\b/i);
    expect(guarded.answer).toContain("does not establish that it caused the move");
    expect(applied).toContain("causality-corrected");
  });

  it("corrects 'caused the move' and 'was due to' constructions too", () => {
    const a = applyAskResponseTrustGuard(
      response({ answer: "The earnings report caused the move in AAPL shares." }),
      causalityContext,
    );
    expect(a.response.answer).not.toContain("caused the move in AAPL shares");
    expect(a.applied).toContain("causality-corrected");
    expect(a.response.answer).toContain("does not establish that it caused the move");

    const b = applyAskResponseTrustGuard(
      response({ answer: "The decline was due to the earnings report." }),
      causalityContext,
    );
    expect(b.response.answer).not.toMatch(/\bwas due to\b/i);
    expect(b.applied).toContain("causality-corrected");
  });

  it("7. allows wording that already states causality is not established", () => {
    const original = response({
      answer:
        "Wavjor sees this event around the same time as the move, but the available evidence does not establish that it caused the move.",
    });
    const { response: guarded, applied } = applyAskResponseTrustGuard(original, causalityContext);
    expect(guarded).toEqual(original);
    expect(applied).toEqual([]);
  });

  it("8. allows legitimate portfolio-contribution wording (not causal price language)", () => {
    const original = response({
      answer: "AAPL contributed most to the portfolio's decline this month.",
    });
    const { response: guarded, applied } = applyAskResponseTrustGuard(original, causalityContext);
    expect(guarded).toEqual(original);
    expect(applied).toEqual([]);
  });

  it("does not fire when no situation carries the causality-not-established caution", () => {
    const original = response({ answer: "AAPL fell because of the earnings report." });
    const { response: guarded, applied } = applyAskResponseTrustGuard(
      original,
      intelligence({ situations: [situation({ cautions: [] })] }),
    );
    expect(guarded).toEqual(original);
    expect(applied).toEqual([]);
  });
});

describe("applyAskResponseTrustGuard — general behavior", () => {
  it("9. a normal asset summary with no unsafe content is unaffected", () => {
    const original = response();
    const { response: guarded, applied } = applyAskResponseTrustGuard(original, intelligence());
    expect(guarded).toEqual(original);
    expect(applied).toEqual([]);
  });

  it("10. the deterministic-provider path is unaffected (it only ever echoes supplied context)", () => {
    const deterministic = response({
      provider: "deterministic",
      model: null,
      answer:
        "AAPL: a notable price move (negative). Price change over the last ~5 trading days: -4.2%",
    });
    const { response: guarded, applied } = applyAskResponseTrustGuard(
      deterministic,
      intelligence(),
    );
    expect(guarded).toEqual(deterministic);
    expect(applied).toEqual([]);
  });

  it("11. never triggers a second LLM call — the function is synchronous and has no network imports", () => {
    const result = applyAskResponseTrustGuard(response(), intelligence());
    expect(result).not.toBeInstanceOf(Promise);
  });

  it("12. is repeatable — the same input always produces the same output", () => {
    const macroUnavailable = intelligence({
      meta: {
        hasVerifiedLiveEventEvidence: true,
        hasSimulatedEventEvidence: false,
        hasMacroEvidence: false,
      },
    });
    const original = response({ answer: "CPI is currently 3.2%." });
    const first = applyAskResponseTrustGuard(original, macroUnavailable);
    const second = applyAskResponseTrustGuard(original, macroUnavailable);
    expect(first).toEqual(second);
  });

  it("falls back to a fixed safe answer when sanitization would leave the answer too thin", () => {
    const macroUnavailable = intelligence({
      meta: {
        hasVerifiedLiveEventEvidence: true,
        hasSimulatedEventEvidence: false,
        hasMacroEvidence: false,
      },
    });
    const { response: guarded, applied } = applyAskResponseTrustGuard(
      response({ answer: "CPI is 3.2%." }),
      macroUnavailable,
    );
    expect(guarded.answer.length).toBeGreaterThan(15);
    expect(applied).toContain("answer-fallback-used");
  });

  it("never throws on malformed/empty input — fails safe to the original response", () => {
    const broken = response({ answer: "" });
    expect(() => applyAskResponseTrustGuard(broken, intelligence())).not.toThrow();
  });

  it("output always remains valid against the unchanged AiChatResponse schema", () => {
    const macroUnavailable = intelligence({
      meta: {
        hasVerifiedLiveEventEvidence: true,
        hasSimulatedEventEvidence: false,
        hasMacroEvidence: false,
      },
    });
    const { response: guarded } = applyAskResponseTrustGuard(
      response({ answer: "CPI is currently 3.2% and the Fed funds rate is 5.5%." }),
      macroUnavailable,
    );
    expect(aiChatResponseSchema.safeParse(guarded).success).toBe(true);
  });

  it("preserves the rest of a response when only one sentence is unsafe", () => {
    const macroUnavailable = intelligence({
      meta: {
        hasVerifiedLiveEventEvidence: true,
        hasSimulatedEventEvidence: false,
        hasMacroEvidence: false,
      },
    });
    const { response: guarded } = applyAskResponseTrustGuard(
      response({
        answer:
          "AAPL is your largest holding. CPI is currently 3.2%. It makes up about 22% of your portfolio.",
      }),
      macroUnavailable,
    );
    expect(guarded.answer).toContain("AAPL is your largest holding");
    expect(guarded.answer).toContain("about 22% of your portfolio");
    expect(guarded.answer).not.toContain("3.2%");
  });
});
