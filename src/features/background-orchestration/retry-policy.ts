import type {
  OrchestrationFailure,
  OrchestrationFailureClassification,
} from "@/features/background-orchestration/types";

/**
 * Retry policy — deterministic failure classification + bounded backoff.
 * No infinite retries, no per-second provider hammering: a job gets at
 * most `MAX_JOB_ATTEMPTS` total attempts with exponential backoff. Exact
 * production delays remain configurable via these exported constants.
 */

export const MAX_JOB_ATTEMPTS = 3;
export const RETRY_BASE_DELAY_MINUTES = 5;
export const RETRY_MAX_DELAY_MINUTES = 60;

/**
 * Known deterministic reason-code prefixes → classification. Everything
 * unrecognized is UNKNOWN and gets bounded retries (fail safely — a novel
 * failure is not proof it is permanent, and not license to retry forever).
 */
const CLASSIFICATION_BY_PREFIX: [string, OrchestrationFailureClassification][] = [
  ["provider-timeout", "RETRYABLE"],
  ["provider-unavailable", "RETRYABLE"],
  ["network", "RETRYABLE"],
  ["upstream-unavailable", "RETRYABLE"],
  // Signal/Radar state store unreadable or unwritable — transient by
  // nature (the store either recovers or the bounded attempts run out);
  // a required persistence failure is NEVER converted into success.
  ["storage-unavailable", "RETRYABLE"],
  ["unsupported-entity", "NON_RETRYABLE"],
  ["invalid-input", "NON_RETRYABLE"],
  ["validation-failed", "NON_RETRYABLE"],
  ["not-wired", "NON_RETRYABLE"],
];

export function classifyFailureReason(reasonCode: string): OrchestrationFailureClassification {
  for (const [prefix, classification] of CLASSIFICATION_BY_PREFIX) {
    if (reasonCode.startsWith(prefix)) return classification;
  }
  return "UNKNOWN";
}

export function backoffDelayMinutes(attempt: number): number {
  return Math.min(
    RETRY_MAX_DELAY_MINUTES,
    RETRY_BASE_DELAY_MINUTES * 2 ** Math.max(0, attempt - 1),
  );
}

export type RetryDecision = {
  retry: boolean;
  delayMinutes: number | null;
  reasonCode: string;
};

/** `attempt` is the attempt that just failed (1-based). */
export function decideRetry(failure: OrchestrationFailure, attempt: number): RetryDecision {
  if (failure.classification === "NON_RETRYABLE") {
    return { retry: false, delayMinutes: null, reasonCode: "retry:non-retryable-failure" };
  }
  if (attempt >= MAX_JOB_ATTEMPTS) {
    return { retry: false, delayMinutes: null, reasonCode: "retry:attempt-cap-reached" };
  }
  return {
    retry: true,
    delayMinutes: backoffDelayMinutes(attempt),
    reasonCode: `retry:scheduled-attempt-${attempt + 1}`,
  };
}

export function nextRetryAt(now: string, delayMinutes: number): string | null {
  const nowMs = Date.parse(now);
  if (Number.isNaN(nowMs)) return null;
  return new Date(nowMs + delayMinutes * 60 * 1000).toISOString();
}
