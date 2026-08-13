/**
 * Final Production Wiring Phase — the ONE generic feature-flag contract,
 * evaluated against the existing `feature_flags` table (see
 * `supabase/migrations/20260725204319_init_profiles_and_rbac.sql`). Every
 * caller in this codebase (Global Scanner gating, per-user discovery
 * fan-out gating, and any future flag) goes through the same evaluator —
 * never a bespoke on/off check duplicated per feature.
 */

export type FeatureFlagRecord = {
  key: string;
  isEnabled: boolean;
  /** 0-100 — deterministic per-(key,userId) bucketing, never random. */
  rolloutPercentage: number;
  targetPlans: string[];
  targetUserIds: string[];
};

export type FeatureFlagEvaluationInput = {
  /** Required for rollout-percentage bucketing and target_user_ids matching — omit for a purely global (non-per-user) flag check. */
  userId?: string | null;
  /** Required for target_plans matching. */
  plan?: string | null;
};

export type FeatureFlagEvaluationResult = {
  enabled: boolean;
  /** Full audit trail — same discipline as every other `reasonCode`/`reasonCodes` in this app. */
  reasonCode: string;
};
