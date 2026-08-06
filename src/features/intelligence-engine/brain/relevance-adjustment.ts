import { clamp } from "@/features/intelligence-engine/scoring";
import { entityOf } from "@/features/intelligence-engine/brain/shared";
import type { SignalEntity } from "@/features/intelligence-engine/types";
import type {
  RankedFinding,
  RelevanceAdjustment,
  UserModel,
} from "@/features/intelligence-engine/brain/types";

const PREFERRED_TOPIC_MULTIPLIER = 1.25;
const IGNORED_TOPIC_MULTIPLIER = 0.75;
const RISK_KIND_BOOST = 1.15;
const MIN_MULTIPLIER = 0.5;
const MAX_MULTIPLIER = 1.5;
/** How quickly an inferred (never explicit) preference's influence halves — a stale inference fades toward neutral, it's never deleted and never treated as false. */
const INFERRED_PREFERENCE_HALF_LIFE_DAYS = 14;
/** Below this decayed confidence, an inferred preference is treated as too stale to apply at all. */
const INFERRED_PREFERENCE_MIN_CONFIDENCE = 20;
const RISK_SENSITIVITY_KEY = "riskSensitivity";
/** A stated/inferred `riskSensitivity` value at or above this is "high" — same threshold whether it came from the map or the typed fallback field. */
const HIGH_RISK_SENSITIVITY_THRESHOLD = 70;

function matchesAnyTopic(entity: SignalEntity, topics: string[]): boolean {
  if (topics.length === 0) return false;
  const haystack = `${entity.label} ${entity.symbol ?? ""}`.toLowerCase();
  return topics.some((topic) => haystack.includes(topic.toLowerCase()));
}

function decayedConfidence(confidence: number, observedAt: string): number {
  const ageDays = (Date.now() - new Date(observedAt).getTime()) / 86_400_000;
  return confidence * Math.pow(0.5, ageDays / INFERRED_PREFERENCE_HALF_LIFE_DAYS);
}

/**
 * Section 7 — "explicit preferences should normally have higher authority,"
 * plus decay for stale inferred ones. Resolves one numeric preference by
 * key: a stated value always wins outright; an inferred value only counts
 * once decayed for staleness, and only if it still clears the minimum
 * confidence; otherwise falls back to the caller-supplied typed field
 * (`fallback`), which itself may be `null` (no signal at all).
 */
function resolveNumericPreference(
  key: string,
  userModel: UserModel,
  fallback: number | null,
): number | null {
  const stated = userModel.statedPreferences[key];
  if (stated && typeof stated.value === "number") return stated.value;

  const inferred = userModel.inferredPreferences[key];
  if (inferred && typeof inferred.value === "number") {
    const confidence = decayedConfidence(inferred.confidence, inferred.observedAt);
    if (confidence >= INFERRED_PREFERENCE_MIN_CONFIDENCE) return inferred.value;
  }

  return fallback;
}

function computeMultiplier(
  entry: RankedFinding,
  userModel: UserModel,
): { multiplier: number; applied: string[] } {
  let multiplier = 1;
  const applied: string[] = [];
  const entity = entityOf(entry.finding);

  if (matchesAnyTopic(entity, userModel.preferredTopics)) {
    multiplier *= PREFERRED_TOPIC_MULTIPLIER;
    applied.push("preferredTopics");
  }
  if (matchesAnyTopic(entity, userModel.ignoredTopics)) {
    multiplier *= IGNORED_TOPIC_MULTIPLIER;
    applied.push("ignoredTopics");
  }

  const isRiskKind = entry.kind === "compound" || entry.kind === "conflict";
  const riskSensitivity = resolveNumericPreference(
    RISK_SENSITIVITY_KEY,
    userModel,
    userModel.riskSensitivity,
  );
  if (isRiskKind && (riskSensitivity ?? 0) >= HIGH_RISK_SENSITIVITY_THRESHOLD) {
    multiplier *= RISK_KIND_BOOST;
    applied.push(RISK_SENSITIVITY_KEY);
  }

  return { multiplier: clamp(multiplier, MIN_MULTIPLIER, MAX_MULTIPLIER), applied };
}

/**
 * User Model Relevance Adjustment (accepted Phase 1.5 architecture, section
 * 15). Purely a re-ordering *view* — the `RankedFinding` objects returned in
 * `adjusted` are the exact same objects passed in (never cloned/mutated), so
 * nothing about `finding.confidence`/`.priority`/evidence/direction can ever
 * be touched here. With no `userModel`, this is the identity function —
 * same array, same order, zero adjustments.
 */
export function applyUserModelRelevance(
  ranked: RankedFinding[],
  userModel: UserModel | null | undefined,
): { adjusted: RankedFinding[]; adjustments: RelevanceAdjustment[] } {
  if (!userModel) {
    return { adjusted: ranked, adjustments: [] };
  }

  const adjustments: RelevanceAdjustment[] = [];
  const weighted = ranked.map((entry) => {
    const { multiplier, applied } = computeMultiplier(entry, userModel);
    adjustments.push({
      findingId: entry.id,
      baseImportance: entry.importance,
      relevanceMultiplier: multiplier,
      interruptionNudge: multiplier > 1 ? 1 : multiplier < 1 ? -1 : 0,
      appliedPreferences: applied,
    });
    return { entry, weightedImportance: entry.importance * multiplier };
  });

  const adjusted = weighted
    .sort((a, b) => b.weightedImportance - a.weightedImportance)
    .map((item) => item.entry);

  return { adjusted, adjustments };
}
