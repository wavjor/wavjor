import { decideRefreshAction, type RefreshDecision } from "@/features/refresh-policy/policy";
import type { SetupState } from "@/features/master-brain/global/types";

/**
 * Master Brain — `SetupState` refresh semantics (§2.13). Reuses
 * `refresh-policy/policy.ts`'s `decideRefreshAction()` DIRECTLY (not
 * duplicated) to answer "is this persisted shadow SetupState fresh enough
 * to just read, or should this symbol be prioritized for reevaluation?" —
 * exactly the question that module was already built to answer, applied
 * to a new state shape.
 *
 * Deliberately NOT a scheduler: this returns a decision only. The existing
 * `background-orchestration` cadence/claim-lease machinery remains the one
 * authoritative scheduler — nothing here queues a job, calls a provider, or
 * loops over users. A future caller (not this phase) could use this to
 * decide whether a shadow-comparison job should re-derive a symbol's
 * `SetupState` before comparing, nothing more.
 */
export function decideSetupStateRefresh(
  setup: Pick<SetupState, "version">,
  now: string,
  expectedCadenceMinutes?: number,
): RefreshDecision {
  return decideRefreshAction(setup.version.evaluatedAt, now, expectedCadenceMinutes);
}
