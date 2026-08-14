import { buildHumanActionDecision } from "@/features/human-action-engine/builder";
import { buildHumanActionInput } from "@/features/human-action-engine/test-fixtures";
import type { HumanActionDecision, HumanActionInput } from "@/features/human-action-engine/types";
import { buildDecisionSnapshot } from "@/features/decision-tracking/snapshot-builder";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";

/** Test-only fixture builders for Position Protection & Decision Tracking V1 — never imported by production code. */

export const FIXTURE_NOW = "2026-08-14T12:00:00.000Z";
export const FIXTURE_USER_ID = "00000000-0000-0000-0000-000000000001";
export const OTHER_USER_ID = "00000000-0000-0000-0000-000000000002";

export function buildDecision(overrides: Partial<HumanActionInput> = {}): HumanActionDecision {
  return buildHumanActionDecision(buildHumanActionInput(overrides));
}

export function buildDecisionSnapshotFixture(
  overrides: Partial<DecisionSnapshot> = {},
  decisionOverrides: Partial<HumanActionInput> = {},
): DecisionSnapshot {
  const decision = buildDecision(decisionOverrides);
  return {
    ...buildDecisionSnapshot({
      userId: FIXTURE_USER_ID,
      decision,
      previous: null,
      profile: decision.personalContext.decisionProfile,
      observedAt: FIXTURE_NOW,
    }),
    ...overrides,
  };
}
