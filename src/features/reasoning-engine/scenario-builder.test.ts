import { describe, expect, it } from "vitest";
import {
  buildScenarios,
  type BuildScenariosInput,
} from "@/features/reasoning-engine/scenario-builder";
import {
  buildReasoningFindingSummary,
  buildReasoningHypothesis,
} from "@/features/reasoning-engine/test-fixtures";
import type { ReasoningConclusion, ReasoningHypothesis } from "@/features/reasoning-engine/types";

function toConclusion(hypothesis: ReasoningHypothesis): ReasoningConclusion {
  return {
    hypothesisId: hypothesis.hypothesisId,
    category: hypothesis.category,
    statement: hypothesis.statement,
    causalLanguageTier: hypothesis.causalLanguageTier,
    status: hypothesis.status,
    evidenceIds: hypothesis.supportingEvidenceIds,
    contradictionIds: [],
  };
}

function baseInput(overrides: Partial<BuildScenariosInput> = {}): BuildScenariosInput {
  return {
    primaryConclusion: null,
    alternativeConclusions: [],
    hypothesesById: new Map(),
    unresolvedQuestions: [],
    finding: buildReasoningFindingSummary({ direction: "neutral" }),
    materiality: 80,
    ...overrides,
  };
}

describe("buildScenarios — every scenario kind", () => {
  it("builds a BASE scenario from the primary conclusion", () => {
    const hypothesis = buildReasoningHypothesis({
      hypothesisId: "h-primary",
      researchConfidence: 80,
    });
    const conclusion = toConclusion(hypothesis);
    const scenarios = buildScenarios(
      baseInput({
        primaryConclusion: conclusion,
        hypothesesById: new Map([["h-primary", hypothesis]]),
      }),
    );
    const base = scenarios.find((s) => s.kind === "BASE");
    expect(base).toBeDefined();
    expect(base!.confidence).toBe(80);
  });

  it("builds an UPSIDE scenario for a qualifying alternative when direction is not positive", () => {
    const alt = buildReasoningHypothesis({
      hypothesisId: "h-alt",
      status: "COMPETING",
      researchConfidence: 60,
    });
    const scenarios = buildScenarios(
      baseInput({
        finding: buildReasoningFindingSummary({ direction: "negative" }),
        alternativeConclusions: [toConclusion(alt)],
        hypothesesById: new Map([["h-alt", alt]]),
      }),
    );
    expect(scenarios.find((s) => s.kind === "UPSIDE")).toBeDefined();
  });

  it("builds a DOWNSIDE scenario for a qualifying alternative when direction is not negative", () => {
    const alt = buildReasoningHypothesis({
      hypothesisId: "h-alt",
      status: "COMPETING",
      researchConfidence: 60,
    });
    const scenarios = buildScenarios(
      baseInput({
        finding: buildReasoningFindingSummary({ direction: "positive" }),
        alternativeConclusions: [toConclusion(alt)],
        hypothesesById: new Map([["h-alt", alt]]),
      }),
    );
    expect(scenarios.find((s) => s.kind === "DOWNSIDE")).toBeDefined();
    expect(scenarios.find((s) => s.kind === "UPSIDE")).toBeUndefined();
  });

  it("builds an UNRESOLVED scenario whenever unresolvedQuestions is non-empty", () => {
    const scenarios = buildScenarios(baseInput({ unresolvedQuestions: ["What caused this?"] }));
    const unresolved = scenarios.find((s) => s.kind === "UNRESOLVED");
    expect(unresolved).toBeDefined();
    expect(unresolved!.conditions).toEqual(["What caused this?"]);
  });

  it("builds all four kinds together when every condition is met, never more than 4", () => {
    const primary = buildReasoningHypothesis({ hypothesisId: "h-primary", researchConfidence: 90 });
    const altUp = buildReasoningHypothesis({
      hypothesisId: "h-up",
      status: "COMPETING",
      researchConfidence: 70,
    });
    const altDown = buildReasoningHypothesis({
      hypothesisId: "h-down",
      status: "COMPETING",
      researchConfidence: 50,
    });
    const scenarios = buildScenarios({
      primaryConclusion: toConclusion(primary),
      alternativeConclusions: [toConclusion(altUp), toConclusion(altDown)],
      hypothesesById: new Map([
        ["h-primary", primary],
        ["h-up", altUp],
        ["h-down", altDown],
      ]),
      unresolvedQuestions: ["Open question."],
      finding: buildReasoningFindingSummary({ direction: "neutral" }),
      materiality: 80,
    });
    expect(scenarios).toHaveLength(4);
    expect(scenarios.map((s) => s.kind).sort()).toEqual([
      "BASE",
      "DOWNSIDE",
      "UNRESOLVED",
      "UPSIDE",
    ]);
    expect(scenarios.length).toBeLessThanOrEqual(4);
  });
});

describe("buildScenarios — never fabricates a scenario to fill a quota", () => {
  it("omits BASE when there is no primary conclusion", () => {
    const scenarios = buildScenarios(baseInput());
    expect(scenarios.find((s) => s.kind === "BASE")).toBeUndefined();
  });

  it("omits UPSIDE/DOWNSIDE when there are no qualifying alternatives", () => {
    const scenarios = buildScenarios(baseInput({ alternativeConclusions: [] }));
    expect(scenarios.find((s) => s.kind === "UPSIDE")).toBeUndefined();
    expect(scenarios.find((s) => s.kind === "DOWNSIDE")).toBeUndefined();
  });

  it("uses two DIFFERENT alternative hypotheses for UPSIDE and DOWNSIDE, never the same one twice", () => {
    const only = buildReasoningHypothesis({
      hypothesisId: "h-only",
      status: "COMPETING",
      researchConfidence: 60,
    });
    const scenarios = buildScenarios(
      baseInput({
        alternativeConclusions: [toConclusion(only)],
        hypothesesById: new Map([["h-only", only]]),
      }),
    );
    // Only one qualifying alternative exists — it can back UPSIDE (picked
    // first) but DOWNSIDE must then be omitted rather than reusing it.
    expect(scenarios.find((s) => s.kind === "UPSIDE")).toBeDefined();
    expect(scenarios.find((s) => s.kind === "DOWNSIDE")).toBeUndefined();
  });

  it("omits UNRESOLVED when there are no unresolved questions", () => {
    const scenarios = buildScenarios(baseInput({ unresolvedQuestions: [] }));
    expect(scenarios.find((s) => s.kind === "UNRESOLVED")).toBeUndefined();
  });
});

describe("buildScenarios — materiality floor", () => {
  it("omits UPSIDE/DOWNSIDE below the materiality floor even with qualifying alternatives", () => {
    const alt = buildReasoningHypothesis({
      hypothesisId: "h-alt",
      status: "COMPETING",
      researchConfidence: 90,
    });
    const scenarios = buildScenarios(
      baseInput({
        alternativeConclusions: [toConclusion(alt)],
        hypothesesById: new Map([["h-alt", alt]]),
        materiality: 5,
      }),
    );
    expect(scenarios.find((s) => s.kind === "UPSIDE")).toBeUndefined();
    expect(scenarios.find((s) => s.kind === "DOWNSIDE")).toBeUndefined();
  });

  it("still builds BASE and UNRESOLVED regardless of materiality (they don't gate on the floor)", () => {
    const primary = buildReasoningHypothesis({ hypothesisId: "h-primary" });
    const scenarios = buildScenarios(
      baseInput({
        primaryConclusion: toConclusion(primary),
        hypothesesById: new Map([["h-primary", primary]]),
        unresolvedQuestions: ["Q"],
        materiality: 0,
      }),
    );
    expect(scenarios.find((s) => s.kind === "BASE")).toBeDefined();
    expect(scenarios.find((s) => s.kind === "UNRESOLVED")).toBeDefined();
  });
});

describe("buildScenarios — confidence bound and invalidation conditions", () => {
  it("never lets any scenario's confidence exceed its underlying hypothesis's researchConfidence", () => {
    const primary = buildReasoningHypothesis({ hypothesisId: "h-primary", researchConfidence: 75 });
    const alt = buildReasoningHypothesis({
      hypothesisId: "h-alt",
      status: "COMPETING",
      researchConfidence: 75,
    });
    const scenarios = buildScenarios({
      primaryConclusion: toConclusion(primary),
      alternativeConclusions: [toConclusion(alt)],
      hypothesesById: new Map([
        ["h-primary", primary],
        ["h-alt", alt],
      ]),
      unresolvedQuestions: [],
      finding: buildReasoningFindingSummary({ direction: "neutral" }),
      materiality: 80,
    });
    for (const scenario of scenarios) {
      expect(scenario.confidence).toBeLessThanOrEqual(75);
    }
    // The non-primary (UPSIDE) scenario is strictly discounted below the primary's.
    const upside = scenarios.find((s) => s.kind === "UPSIDE")!;
    const base = scenarios.find((s) => s.kind === "BASE")!;
    expect(upside.confidence).toBeLessThan(base.confidence);
  });

  it("always includes at least one invalidation condition per non-UNRESOLVED scenario", () => {
    const primary = buildReasoningHypothesis({ hypothesisId: "h-primary" });
    const scenarios = buildScenarios(
      baseInput({
        primaryConclusion: toConclusion(primary),
        hypothesesById: new Map([["h-primary", primary]]),
      }),
    );
    const base = scenarios.find((s) => s.kind === "BASE")!;
    expect(base.invalidationConditions.length).toBeGreaterThan(0);
  });

  it("mentions missing evidence types in invalidation conditions when present", () => {
    const primary = buildReasoningHypothesis({
      hypothesisId: "h-primary",
      missingEvidenceTypes: ["macro"],
    });
    const scenarios = buildScenarios(
      baseInput({
        primaryConclusion: toConclusion(primary),
        hypothesesById: new Map([["h-primary", primary]]),
      }),
    );
    const base = scenarios.find((s) => s.kind === "BASE")!;
    expect(base.invalidationConditions.join(" ")).toContain("macro");
  });
});

describe("buildScenarios — no mutation and determinism", () => {
  it("never mutates the input hypotheses map or conclusions", () => {
    const primary = buildReasoningHypothesis({ hypothesisId: "h-primary" });
    const conclusion = toConclusion(primary);
    const snapshot = JSON.parse(JSON.stringify({ primary, conclusion }));
    Object.freeze(primary.supportingEvidenceIds);
    Object.freeze(primary);
    Object.freeze(conclusion.evidenceIds);
    Object.freeze(conclusion);
    const input = baseInput({
      primaryConclusion: conclusion,
      hypothesesById: new Map([["h-primary", primary]]),
    });
    expect(() => buildScenarios(input)).not.toThrow();
    expect(JSON.parse(JSON.stringify({ primary, conclusion }))).toEqual(snapshot);
  });

  it("is deterministic across repeated calls with the same input", () => {
    const primary = buildReasoningHypothesis({ hypothesisId: "h-primary" });
    const input = baseInput({
      primaryConclusion: toConclusion(primary),
      hypothesesById: new Map([["h-primary", primary]]),
      unresolvedQuestions: ["Q"],
    });
    expect(buildScenarios(input)).toEqual(buildScenarios(input));
  });
});
