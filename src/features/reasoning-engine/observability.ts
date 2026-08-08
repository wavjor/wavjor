import type { ReasoningDepth } from "@/features/intelligence-engine/brain/types";
import type {
  ReasoningConfidenceTier,
  ReasoningFeedbackType,
  ReasoningMode,
  ReasoningResult,
  ReasoningResultStatus,
} from "@/features/reasoning-engine/types";

/**
 * Phase 4D.3 — bounded, structured observability for the Reasoning Engine.
 * Purely additive instrumentation over the existing `service.ts`/`actions.ts`
 * production paths (Phase 4B/4D.1/4D.2) — never a second execution path,
 * never a behavior change. Every event carries closed-vocabulary enums,
 * ids, booleans, and numbers only: no raw portfolio data, no raw Memory
 * facts, no raw evidence arrays, no prompts, no secrets, no full
 * `ReasoningResult` payload, and no feedback note text. See `recordReasoningEvent`
 * for the never-throw guarantee that keeps a logging failure from ever
 * breaking a real reasoning run.
 */

type CommonEventFields = {
  timestamp: string;
  userId: string;
  isDevPreview: boolean;
};

/** Where a `REASONING_FAILED` event originated — a closed vocabulary, never the raw error message (which may be logged separately via `console.error`, matching this module's existing convention). */
export type ReasoningFailureStage = "RESOLVE_INPUTS" | "ORCHESTRATOR";

export type ReasoningRunEvent =
  | (CommonEventFields & {
      type: "REASONING_REQUESTED";
      findingId: string;
      entryPoint: "peek" | "start";
      eligible: boolean;
    })
  | (CommonEventFields & {
      type: "REASONING_CACHE_HIT" | "REASONING_PERSISTED_HIT";
      findingId: string;
      mode: ReasoningMode;
      status: ReasoningResultStatus;
      confidenceTier: ReasoningConfidenceTier;
    })
  | (CommonEventFields & {
      type: "REASONING_STARTED";
      findingId: string;
      requestedDepth: ReasoningDepth;
      researchAvailable: boolean;
      memoryDegraded: boolean;
    })
  | (CommonEventFields & {
      type: "REASONING_COMPLETED" | "REASONING_PARTIAL";
      findingId: string;
      mode: ReasoningMode;
      status: ReasoningResultStatus;
      confidenceTier: ReasoningConfidenceTier;
      durationMs: number;
      deterministicVersion: string;
    })
  | (CommonEventFields & {
      type: "REASONING_FAILED";
      findingId: string;
      stage: ReasoningFailureStage;
      /** `null` only for a `RESOLVE_INPUTS`-stage failure — no fresh-run timer was ever started. */
      durationMs: number | null;
      /** `null` only for a `RESOLVE_INPUTS`-stage failure — no `ReasoningResult` was ever built. */
      mode: ReasoningMode | null;
      deterministicVersion: string | null;
    })
  | (CommonEventFields & {
      type: "REASONING_PERSISTENCE_FAILED";
      findingId: string;
      resultStatus: ReasoningResultStatus;
    });

/** Feedback events (Phase 4D.2 instrumentation) are scoped to a `reasoningResultId`, never a `findingId` — mirrors `feedback-repository.ts`'s own key. */
export type ReasoningFeedbackEvent =
  | (CommonEventFields & {
      type: "REASONING_FEEDBACK_SUBMITTED" | "REASONING_FEEDBACK_UPDATED";
      reasoningResultId: string;
      feedbackType: ReasoningFeedbackType;
    })
  | (CommonEventFields & {
      type: "REASONING_FEEDBACK_FAILED";
      reasoningResultId: string;
    });

export type ReasoningObservabilityEvent = ReasoningRunEvent | ReasoningFeedbackEvent;

export type ReasoningObservabilitySink = {
  record(event: ReasoningObservabilityEvent): void;
};

/** Safe default: structured `console.info`, mirroring the module's existing `console.error` degrade-log convention (no other observability abstraction exists yet in this codebase). Never throws on its own. */
const consoleSink: ReasoningObservabilitySink = {
  record(event) {
    console.info(`[reasoning-engine/observability] ${event.type}`, event);
  },
};

let activeSink: ReasoningObservabilitySink = consoleSink;

/** Test-only sink override — never called from production code. Pass `null` to restore the default console sink. */
export function setReasoningObservabilitySink(sink: ReasoningObservabilitySink | null): void {
  activeSink = sink ?? consoleSink;
}

/**
 * The one entry point every Reasoning Engine call site uses to emit an
 * event. Best-effort only: a throwing sink (a future remote sink failing to
 * flush, or a throwing test override) is swallowed here, never propagated —
 * observability must never turn a valid reasoning run, or a valid feedback
 * write, into a failure.
 */
export function recordReasoningEvent(event: ReasoningObservabilityEvent): void {
  try {
    activeSink.record(event);
  } catch {
    // Observability must never break Reasoning — swallow silently.
  }
}

/**
 * Dispatches the correct terminal event (`REASONING_COMPLETED` /
 * `REASONING_PARTIAL` / `REASONING_FAILED`) for a freshly-computed
 * `ReasoningResult` — a plain, exported, directly-testable function (this
 * codebase's own established pattern for logic that would otherwise only be
 * reachable via a full integration run) so PARTIAL/FAILED dispatch can be
 * unit-tested against a hand-built `ReasoningResult` fixture, without
 * needing to force those statuses through the real orchestrator pipeline
 * (`PARTIAL` in particular is only reachable there via an injected
 * test-only failing stage — see `orchestrator.test.ts`). Every
 * `ReasoningResult` the orchestrator ever returns already carries `mode`/
 * `deterministicVersion` regardless of status (`result-builder.ts`'s
 * `buildReasoningResult` sets both unconditionally), so this never needs a
 * `null` fallback the way the `RESOLVE_INPUTS`-stage `REASONING_FAILED`
 * (emitted directly by `service.ts` when no `ReasoningResult` was ever
 * built) does.
 */
export function recordReasoningOutcome(
  result: ReasoningResult,
  common: { userId: string; isDevPreview: boolean; durationMs: number },
): void {
  const timestamp = new Date().toISOString();

  if (result.status === "FAILED") {
    recordReasoningEvent({
      type: "REASONING_FAILED",
      timestamp,
      userId: common.userId,
      isDevPreview: common.isDevPreview,
      findingId: result.findingId,
      stage: "ORCHESTRATOR",
      durationMs: common.durationMs,
      mode: result.mode,
      deterministicVersion: result.deterministicVersion,
    });
    return;
  }

  recordReasoningEvent({
    type: result.status === "PARTIAL" ? "REASONING_PARTIAL" : "REASONING_COMPLETED",
    timestamp,
    userId: common.userId,
    isDevPreview: common.isDevPreview,
    findingId: result.findingId,
    mode: result.mode,
    status: result.status,
    confidenceTier: result.confidence.tier,
    durationMs: common.durationMs,
    deterministicVersion: result.deterministicVersion,
  });
}
