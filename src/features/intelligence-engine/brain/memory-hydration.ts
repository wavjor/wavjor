import type {
  InferredPreference,
  StatedPreference,
  UserModel,
} from "@/features/intelligence-engine/brain/types";
import type { MemoryContext } from "@/features/memory-engine/context";

/**
 * Turns a `MemoryContext` into the `UserModel` `runBrain()` already accepts
 * (`RunBrainInput.userModel`) — the existing extension point
 * `applyUserModelRelevance()`/`relevance-adjustment.ts` was built against.
 * This file is the ONLY place Memory Engine data is translated into a
 * Brain-owned type; `runBrain()` itself, `relevance-adjustment.ts`, and
 * every other Brain module are completely unchanged — they still just
 * consume whatever `UserModel | null` they're handed, unaware of where it
 * came from.
 *
 * Only reads `EXPLICIT_PREFERENCE`/`INFERRED_PREFERENCE` memory — the two
 * types that map directly onto `UserModel.statedPreferences`/
 * `inferredPreferences` without inventing anything. Every other `UserModel`
 * field (`investmentHorizon`, `riskSensitivity`, `preferredTopics`,
 * `ignoredTopics`, `notificationSensitivity`, `researchDepthPreference`,
 * `shortTermMovementImportance`, `concentrationImportance`) stays at its
 * honest "no data" default (`null`/`[]`) — no automatic preference
 * learning or topic inference happens here; `relevance-adjustment.ts`
 * already reads `riskSensitivity` generically out of `statedPreferences`/
 * `inferredPreferences` by key (see `resolveNumericPreference()`), so
 * hydrating just the two generic maps is sufficient for that path to work
 * end-to-end without this function guessing at anything.
 *
 * A `CONFLICTED` preference is deliberately excluded, not resolved here —
 * an unresolved disagreement between two memory records is not this
 * function's call to make.
 */
export function hydrateUserModelFromMemory(context: MemoryContext, now: string): UserModel | null {
  const statedPreferences: Record<string, StatedPreference> = {};
  const inferredPreferences: Record<string, InferredPreference> = {};

  for (const entry of context.entries) {
    if (entry.status !== "ACTIVE") continue;

    if (entry.payload.type === "EXPLICIT_PREFERENCE") {
      statedPreferences[entry.payload.key] = {
        value: entry.payload.value,
        source: "explicit",
        setAt: entry.lastObservedAt,
      };
    } else if (entry.payload.type === "INFERRED_PREFERENCE") {
      inferredPreferences[entry.payload.key] = {
        value: entry.payload.value,
        source: "inferred",
        confidence: entry.effectiveConfidence,
        observedAt: entry.lastObservedAt,
      };
    }
  }

  const preferenceCount =
    Object.keys(statedPreferences).length + Object.keys(inferredPreferences).length;
  // Nothing to hydrate: return `null` so `applyUserModelRelevance()` takes
  // its own `!userModel` identity path (same array, zero adjustments) —
  // exactly today's behavior, not a UserModel that merely happens to have
  // no effect.
  if (preferenceCount === 0) return null;

  const confidences = [
    ...Object.values(statedPreferences).map(() => 100), // explicit is always full-strength
    ...Object.values(inferredPreferences).map((pref) => pref.confidence),
  ];
  const preferenceConfidence = Math.round(
    confidences.reduce((sum, value) => sum + value, 0) / confidences.length,
  );

  return {
    investmentHorizon: null,
    riskSensitivity: null,
    preferredTopics: [],
    ignoredTopics: [],
    notificationSensitivity: null,
    researchDepthPreference: null,
    shortTermMovementImportance: null,
    concentrationImportance: null,
    statedPreferences,
    inferredPreferences,
    preferenceConfidence,
    lastUpdatedAt: now,
  };
}
