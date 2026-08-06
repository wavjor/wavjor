import { finalizeSignal } from "@/features/intelligence-engine/evaluators/shared";
import { buildStories } from "@/features/intelligence-engine/story-engine";
import type {
  EvaluatorId,
  IntelligenceSignal,
  SignalDirection,
  SignalEntity,
  SignalEvidence,
  SignalStrength,
} from "@/features/intelligence-engine/types";
import type { UserModel } from "@/features/intelligence-engine/brain/types";

/** Test-only fixture builders for the Brain module — never imported by production code. */

let signalCounter = 0;

export function buildSignal(overrides: {
  evaluator: EvaluatorId;
  entity?: SignalEntity;
  direction?: SignalDirection;
  strength?: SignalStrength;
  confidence?: number;
  personalImpact?: number;
  novelty?: number;
  headline?: string;
  description?: string;
  evidence?: SignalEvidence[];
}): IntelligenceSignal {
  signalCounter += 1;
  return finalizeSignal({
    id: `test-signal-${signalCounter}`,
    evaluator: overrides.evaluator,
    entity: overrides.entity ?? { type: "holding", symbol: "NVDA", label: "NVDA" },
    direction: overrides.direction ?? "negative",
    strength: overrides.strength ?? "STRONG",
    confidence: overrides.confidence ?? 90,
    personalImpact: overrides.personalImpact ?? 80,
    novelty: overrides.novelty ?? 50,
    headline: overrides.headline ?? "Test signal",
    description: overrides.description ?? "Test description",
    evidence: overrides.evidence ?? [
      {
        metric: "Test metric",
        value: "42",
        unit: "%",
        source: "test-source",
        timeframe: "current",
      },
    ],
  });
}

/** Real `buildStories()` (story-engine.ts, unchanged) over a fixture signal set — more realistic than hand-building `IntelligenceStory` objects, and exercises the exact same grouping every other Brain consumer relies on. */
export function storiesFromSignals(signals: IntelligenceSignal[]) {
  return buildStories(signals.filter((signal) => signal.status === "active"));
}

export const SAMPLE_USER_MODEL: UserModel = {
  investmentHorizon: "long",
  riskSensitivity: 80,
  preferredTopics: ["NVDA"],
  ignoredTopics: [],
  notificationSensitivity: 50,
  researchDepthPreference: null,
  shortTermMovementImportance: null,
  concentrationImportance: null,
  statedPreferences: {},
  inferredPreferences: {},
  preferenceConfidence: 50,
  lastUpdatedAt: new Date().toISOString(),
};
