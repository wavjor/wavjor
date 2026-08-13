import type {
  FeatureFlagEvaluationInput,
  FeatureFlagEvaluationResult,
  FeatureFlagRecord,
} from "@/features/feature-flags/types";

/**
 * Final Production Wiring Phase — pure, zero-I/O evaluation logic. Takes an
 * already-fetched `FeatureFlagRecord` (or `null` when no row exists) and
 * decides on/off deterministically. `service.ts` is the only caller that
 * touches Supabase; this function is independently unit-testable and never
 * imports a client.
 *
 * Precedence, most to least specific:
 * 1. missing/disabled flag → always false.
 * 2. explicit `target_user_ids` match → always true (an operator's direct
 *    override for a specific user, regardless of rollout state).
 * 3. explicit `target_plans` match → always true (same override, by plan).
 * 4. `rollout_percentage` — 0 is always false, 100 is always true (so a
 *    purely global on/off flag works with no `userId` at all: an operator
 *    turns a global concern on by setting `rollout_percentage: 100`);
 *    anything in between requires a stable `userId` to bucket
 *    deterministically — with none, fails closed to false rather than
 *    guessing.
 */
function djb2(input: string): number {
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
  }
  return hash >>> 0;
}

export function evaluateFeatureFlag(
  flag: FeatureFlagRecord | null,
  input: FeatureFlagEvaluationInput = {},
): FeatureFlagEvaluationResult {
  if (!flag) return { enabled: false, reasonCode: "flag-not-found" };
  if (!flag.isEnabled) return { enabled: false, reasonCode: "flag-disabled" };

  if (input.userId && flag.targetUserIds.includes(input.userId)) {
    return { enabled: true, reasonCode: "targeted-user" };
  }
  if (input.plan && flag.targetPlans.includes(input.plan)) {
    return { enabled: true, reasonCode: "targeted-plan" };
  }

  if (flag.rolloutPercentage <= 0) return { enabled: false, reasonCode: "rollout-zero" };
  if (flag.rolloutPercentage >= 100) return { enabled: true, reasonCode: "rollout-full" };
  if (!input.userId) {
    return { enabled: false, reasonCode: "rollout-requires-stable-identity" };
  }

  const bucket = djb2(`${flag.key}:${input.userId}`) % 100;
  return bucket < flag.rolloutPercentage
    ? { enabled: true, reasonCode: "rollout-bucket-included" }
    : { enabled: false, reasonCode: "rollout-bucket-excluded" };
}
