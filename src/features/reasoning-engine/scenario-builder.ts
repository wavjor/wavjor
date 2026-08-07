import type {
  ReasoningConclusion,
  ReasoningFindingSummary,
  ReasoningHypothesis,
  ReasoningScenario,
  ScenarioKind,
} from "@/features/reasoning-engine/types";

/**
 * Scenario Builder (Phase 4A.2). Produces AT MOST one scenario per
 * `ScenarioKind` (`BASE`/`UPSIDE`/`DOWNSIDE`/`UNRESOLVED`) — a hard ceiling
 * of 4 by construction, never a truncated longer list. Never a price
 * prediction: every scenario is conditions/impact/horizon/invalidation
 * text, built only from an already-computed `ReasoningConclusion` +
 * `ReasoningHypothesis` pair. A scenario kind is simply OMITTED when
 * nothing real qualifies for it — never fabricated to fill a quota.
 */

const MATERIALITY_FLOOR = 30;
/** Non-primary scenarios are discounted relative to the underlying hypothesis's own confidence — this is also what structurally guarantees `confidence <= researchConfidence` for UPSIDE/DOWNSIDE (BASE copies it exactly, still never exceeding it). */
const ALTERNATIVE_CONFIDENCE_DISCOUNT = 0.8;

function userImpactFor(materiality: number): "LOW" | "MODERATE" | "HIGH" {
  if (materiality < 34) return "LOW";
  if (materiality < 67) return "MODERATE";
  return "HIGH";
}

function invalidationConditionsFor(hypothesis: ReasoningHypothesis): string[] {
  const conditions: string[] = [];
  if (hypothesis.missingEvidenceTypes.length > 0) {
    conditions.push(`New evidence covering: ${hypothesis.missingEvidenceTypes.join(", ")}.`);
  }
  if (hypothesis.conflictingEvidenceIds.length > 0) {
    conditions.push("Resolution of the conflicting evidence already on record.");
  }
  if (conditions.length === 0) {
    conditions.push("No specific invalidation condition identified from current evidence.");
  }
  return conditions;
}

function buildScenarioFromConclusion(
  kind: Exclude<ScenarioKind, "UNRESOLVED">,
  conclusion: ReasoningConclusion,
  hypothesis: ReasoningHypothesis,
  materiality: number,
): ReasoningScenario {
  const confidence =
    kind === "BASE"
      ? hypothesis.researchConfidence
      : Math.round(hypothesis.researchConfidence * ALTERNATIVE_CONFIDENCE_DISCOUNT);

  return {
    scenarioId: `scenario:${kind.toLowerCase()}:${hypothesis.hypothesisId}`,
    kind,
    conditions: [conclusion.statement],
    supportingEvidenceIds: [...conclusion.evidenceIds],
    contradictingEvidenceIds: [...hypothesis.conflictingEvidenceIds],
    userImpact: userImpactFor(materiality),
    timeHorizon: hypothesis.timeHorizon,
    confidence,
    invalidationConditions: invalidationConditionsFor(hypothesis),
  };
}

function buildUnresolvedScenario(
  unresolvedQuestions: string[],
  materiality: number,
): ReasoningScenario {
  return {
    scenarioId: "scenario:unresolved",
    kind: "UNRESOLVED",
    conditions: [...unresolvedQuestions].slice(0, 3),
    supportingEvidenceIds: [],
    contradictingEvidenceIds: [],
    userImpact: userImpactFor(materiality),
    timeHorizon: "IMMEDIATE",
    confidence: 0,
    invalidationConditions: ["Sufficient new evidence resolves the open question(s)."],
  };
}

export type BuildScenariosInput = {
  primaryConclusion: ReasoningConclusion | null;
  alternativeConclusions: ReasoningConclusion[];
  hypothesesById: Map<string, ReasoningHypothesis>;
  unresolvedQuestions: string[];
  finding: ReasoningFindingSummary;
  /** 0-100, already computed by `materiality.ts` — never recomputed here. */
  materiality: number;
};

type QualifyingAlternative = { conclusion: ReasoningConclusion; hypothesis: ReasoningHypothesis };

/**
 * Never mutates any input. `finding.direction` decides which of
 * UPSIDE/DOWNSIDE is even meaningful to construct: a finding already
 * `"positive"` has no further "upside" to describe (only DOWNSIDE is
 * possible); a `"negative"` finding has no further "downside" (only
 * UPSIDE); `"neutral"` allows both. UPSIDE and DOWNSIDE always draw from
 * two DIFFERENT alternative hypotheses (ranked by `researchConfidence`,
 * `hypothesisId` tie-break) — never the same one twice.
 */
export function buildScenarios(input: BuildScenariosInput): ReasoningScenario[] {
  const scenarios: ReasoningScenario[] = [];

  if (input.primaryConclusion) {
    const hypothesis = input.hypothesesById.get(input.primaryConclusion.hypothesisId);
    if (hypothesis) {
      scenarios.push(
        buildScenarioFromConclusion("BASE", input.primaryConclusion, hypothesis, input.materiality),
      );
    }
  }

  if (input.materiality >= MATERIALITY_FLOOR) {
    const qualifying: QualifyingAlternative[] = input.alternativeConclusions
      .map((conclusion) => {
        const hypothesis = input.hypothesesById.get(conclusion.hypothesisId);
        return hypothesis ? { conclusion, hypothesis } : null;
      })
      .filter((entry): entry is QualifyingAlternative => entry !== null)
      .sort(
        (a, b) =>
          b.hypothesis.researchConfidence - a.hypothesis.researchConfidence ||
          a.hypothesis.hypothesisId.localeCompare(b.hypothesis.hypothesisId),
      );

    let cursor = 0;
    if (input.finding.direction !== "positive" && qualifying[cursor]) {
      const { conclusion, hypothesis } = qualifying[cursor];
      scenarios.push(
        buildScenarioFromConclusion("UPSIDE", conclusion, hypothesis, input.materiality),
      );
      cursor += 1;
    }
    if (input.finding.direction !== "negative" && qualifying[cursor]) {
      const { conclusion, hypothesis } = qualifying[cursor];
      scenarios.push(
        buildScenarioFromConclusion("DOWNSIDE", conclusion, hypothesis, input.materiality),
      );
      cursor += 1;
    }
  }

  if (input.unresolvedQuestions.length > 0) {
    scenarios.push(buildUnresolvedScenario(input.unresolvedQuestions, input.materiality));
  }

  return scenarios;
}
