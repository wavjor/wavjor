"use client";

import { useEffect, useState } from "react";
import { Brain, Loader2, Meh, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  getReasoningStatusForFindingAction,
  setReasoningFeedbackAction,
  startReasoningForFindingAction,
} from "@/features/reasoning-engine/actions";
import { explainReasoningResultAction } from "@/features/ai-analysis/actions";
import { getAiDisclaimer } from "@/features/ai-analysis/types";
import {
  buildReasoningExplainInput,
  conclusionLine,
  noPrimaryConclusionMessage,
} from "@/components/dashboard/reasoning-panel-helpers";
import type { ReasoningFeedbackType, ReasoningResult } from "@/features/reasoning-engine/types";

type FeedbackStatus = "idle" | "submitting" | "submitted" | "error";

const FEEDBACK_OPTIONS: { type: ReasoningFeedbackType; label: string; icon: typeof ThumbsUp }[] = [
  { type: "HELPFUL", label: "Helpful", icon: ThumbsUp },
  { type: "NOT_HELPFUL", label: "Not helpful", icon: ThumbsDown },
  { type: "UNCLEAR", label: "Unclear", icon: Meh },
];

type PanelStatus = "checking" | "not-eligible" | "not-started" | "starting" | "available" | "error";

const STATUS_LABEL: Record<ReasoningResult["status"], string> = {
  COMPLETED: "Completed",
  PARTIAL: "Partial",
  INSUFFICIENT_EVIDENCE: "Insufficient evidence",
  CONFLICTING_EVIDENCE: "Conflicting evidence",
  NO_REASONING_NEEDED: "Not needed",
  FAILED: "Failed",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
};

const STATUS_TONE: Record<ReasoningResult["status"], string> = {
  COMPLETED: "text-gain",
  PARTIAL: "text-muted-foreground",
  INSUFFICIENT_EVIDENCE: "text-muted-foreground",
  CONFLICTING_EVIDENCE: "text-loss",
  NO_REASONING_NEEDED: "text-muted-foreground",
  FAILED: "text-loss",
  EXPIRED: "text-muted-foreground",
  CANCELLED: "text-muted-foreground",
};

/**
 * Phase 4C — the Reasoning Engine's UI surface inside the intelligence
 * detail drawer, mirroring `ResearchPanel`'s own established shape exactly:
 * checks status via `getReasoningStatusForFindingAction()` (read-only, never
 * triggers a run) whenever the drawer opens on an eligible finding, and only
 * starts a real run from the explicit "Reason about this" button click
 * (`startReasoningForFindingAction`) — same "explicit generation only, never
 * automatic" cost discipline as Research/"Explain with AI" elsewhere in this
 * drawer.
 *
 * Renders only the fields product review approved for this surface: primary
 * conclusion (or an honest "no single explanation" fallback — never
 * fabricated), alternative explanations, unresolved questions, confidence
 * tier, uncertainty, scenarios (when present), missing evidence, time
 * horizon, next consideration, and a research-needed notice. Deliberately
 * never renders `reasoningId`/`requestId`/`cacheFingerprint`/
 * `deterministicVersion`/`memorySummary`/raw evidence ids — none of those are
 * useful to a user and several are internal bookkeeping only.
 */
export function ReasoningPanel({
  findingId,
  findingHeadline,
  eligible,
  open,
}: {
  findingId: string;
  findingHeadline: string;
  eligible: boolean;
  open: boolean;
}) {
  const [status, setStatus] = useState<PanelStatus>(eligible ? "checking" : "not-eligible");
  const [result, setResult] = useState<ReasoningResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiProvider, setAiProvider] = useState<"deterministic" | "openai" | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isExplaining, setIsExplaining] = useState(false);
  const [hasRequestedAi, setHasRequestedAi] = useState(false);

  const [feedbackStatus, setFeedbackStatus] = useState<FeedbackStatus>("idle");
  const [selectedFeedback, setSelectedFeedback] = useState<ReasoningFeedbackType | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    setAiExplanation(null);
    setAiProvider(null);
    setAiError(null);
    setIsExplaining(false);
    setHasRequestedAi(false);
    setFeedbackStatus("idle");
    setSelectedFeedback(null);
    setFeedbackError(null);

    if (!eligible) {
      setStatus("not-eligible");
      setResult(null);
      setError(null);
      return;
    }
    if (!open) return;

    let cancelled = false;
    setStatus("checking");
    setResult(null);
    setError(null);

    getReasoningStatusForFindingAction(findingId).then((response) => {
      if (cancelled) return;
      if ("error" in response) {
        setStatus("error");
        setError(response.error);
        return;
      }
      if (response.status === "not-eligible") {
        setStatus("not-eligible");
      } else if (response.status === "available") {
        setResult(response.result);
        setStatus("available");
      } else {
        setStatus("not-started");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [findingId, open, eligible]);

  async function handleStartReasoning() {
    setStatus("starting");
    setError(null);
    const response = await startReasoningForFindingAction(findingId);
    if ("error" in response) {
      setStatus("error");
      setError(response.error);
      return;
    }
    setResult(response.result);
    setStatus("available");
  }

  /**
   * User-triggered only (a button click), never automatic — matching this
   * app's established "explicit generation only, never automatic" cost
   * discipline. The AI presenter only ever explains the already-computed
   * `result` in plain English; it cannot alter `status`/confidence/causal
   * language/`nextConsideration`, and the deterministic result above remains
   * what's actually displayed either way.
   */
  async function handleExplainWithAi() {
    if (!result || hasRequestedAi) return;
    setHasRequestedAi(true);
    setIsExplaining(true);
    setAiError(null);

    const response = await explainReasoningResultAction(
      buildReasoningExplainInput(findingHeadline, result),
    );

    if ("error" in response) {
      setAiError(response.error);
    } else {
      setAiExplanation(response.explanation.explanation);
      setAiProvider(response.explanation.provider);
    }
    setIsExplaining(false);
  }

  /**
   * Phase 4D.2 — DATA ONLY. Submits the user's own reaction to the
   * already-displayed `result` and never touches `result`/`status`: a
   * write failure only ever sets `feedbackError` (rendered inline, below
   * the result), so the deterministic result stays fully visible either
   * way. Never calls `startReasoningForFindingAction`/
   * `runReasoningForFinding` or anything Research-related — this is a
   * single, explicit, user-triggered write, not a trigger for recomputation.
   */
  async function handleFeedback(type: ReasoningFeedbackType) {
    if (!result || feedbackStatus === "submitting") return;
    setFeedbackStatus("submitting");
    setFeedbackError(null);

    const response = await setReasoningFeedbackAction(result.reasoningId, type);

    if ("error" in response) {
      setFeedbackStatus("error");
      setFeedbackError(response.error);
      return;
    }
    setSelectedFeedback(response.feedback.feedbackType);
    setFeedbackStatus("submitted");
  }

  if (status === "not-eligible") return null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] uppercase">
        <Brain className="size-3.5" aria-hidden="true" />
        Reasoning
      </p>

      {status === "checking" ? (
        <div className="flex items-center gap-2 py-1">
          <Loader2 className="text-muted-foreground size-3.5 animate-spin" aria-hidden="true" />
          <p className="text-muted-foreground text-xs">Checking reasoning status...</p>
        </div>
      ) : status === "not-started" ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleStartReasoning}
          className="w-fit gap-1.5"
        >
          <Brain className="size-3.5" aria-hidden="true" />
          Reason about this
        </Button>
      ) : status === "starting" ? (
        <div className="flex items-center gap-2 py-1">
          <Loader2 className="text-muted-foreground size-3.5 animate-spin" aria-hidden="true" />
          <p className="text-muted-foreground text-xs">Reasoning...</p>
        </div>
      ) : status === "error" ? (
        <p className="text-loss text-xs">{error}</p>
      ) : status === "available" && result ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                Status
              </span>
              <span className={cn("text-sm font-semibold", STATUS_TONE[result.status])}>
                {STATUS_LABEL[result.status]}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                Confidence
              </span>
              <span className="text-foreground text-sm font-semibold">
                {result.confidence.tier}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                Time horizon
              </span>
              <span className="text-foreground text-sm font-semibold">{result.timeHorizon}</span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
              Primary conclusion
            </p>
            <p className="text-foreground/90 text-sm leading-relaxed">
              {result.primaryConclusion
                ? conclusionLine(result.primaryConclusion)
                : noPrimaryConclusionMessage(result)}
            </p>
          </div>

          {result.alternativeConclusions.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                Alternative explanations
              </p>
              <ul className="flex flex-col gap-1.5">
                {result.alternativeConclusions.map((conclusion) => (
                  <li
                    key={conclusion.hypothesisId}
                    className="text-muted-foreground text-xs leading-relaxed"
                  >
                    {conclusionLine(conclusion)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.unresolvedQuestions.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                Unresolved questions
              </p>
              <ul className="flex flex-col gap-1.5">
                {result.unresolvedQuestions.map((question) => (
                  <li key={question} className="text-muted-foreground text-xs leading-relaxed">
                    {question}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.scenarios.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                Scenarios — not predictions
              </p>
              <ul className="flex flex-col gap-2">
                {result.scenarios.map((scenario) => (
                  <li
                    key={scenario.scenarioId}
                    className="border-border/40 flex flex-col gap-1 rounded-lg border p-2.5"
                  >
                    <span className="text-foreground/90 text-xs font-semibold">
                      {scenario.kind} — {scenario.userImpact.toLowerCase()} impact,{" "}
                      {scenario.timeHorizon.toLowerCase().replace("_", " ")}
                    </span>
                    {scenario.conditions.length > 0 && (
                      <span className="text-muted-foreground text-xs leading-relaxed">
                        If: {scenario.conditions.join("; ")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.uncertainty.level !== "LOW" && (
            <div className="flex flex-col gap-1.5">
              <p className="text-loss text-[10px] font-semibold tracking-[0.14em] uppercase">
                {result.uncertainty.level.charAt(0) +
                  result.uncertainty.level.slice(1).toLowerCase()}{" "}
                uncertainty
              </p>
              <ul className="flex flex-col gap-1.5">
                {result.uncertainty.reasons.map((reason) => (
                  <li key={reason} className="text-muted-foreground text-xs leading-relaxed">
                    {reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.missingEvidence.length > 0 && (
            <p className="text-muted-foreground text-xs">
              Still missing: {result.missingEvidence.join(", ")}
            </p>
          )}

          {result.nextConsideration && (
            <div className="flex flex-col gap-1">
              <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                Next consideration
              </p>
              <p className="text-foreground/90 text-sm leading-relaxed">
                {result.nextConsideration.headline}
              </p>
              <p className="text-muted-foreground text-xs leading-relaxed">
                {result.nextConsideration.rationale}
              </p>
            </div>
          )}

          {result.researchNeeded && (
            <p className="text-muted-foreground text-xs leading-relaxed">
              Wavjor thinks more research could help: {result.researchNeeded.reason}
            </p>
          )}

          <div className="flex flex-col gap-2">
            {!hasRequestedAi ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExplainWithAi}
                className="w-fit gap-1.5"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                Explain with AI
              </Button>
            ) : isExplaining ? (
              <div className="flex items-center gap-2 py-1">
                <Loader2
                  className="text-muted-foreground size-3.5 animate-spin"
                  aria-hidden="true"
                />
                <p className="text-muted-foreground text-xs">Generating explanation...</p>
              </div>
            ) : aiError ? (
              <p className="text-loss text-xs">{aiError}</p>
            ) : aiExplanation ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-foreground/90 text-sm leading-relaxed">{aiExplanation}</p>
                {aiProvider && (
                  <p className="text-muted-foreground/70 text-[10px]">
                    {getAiDisclaimer(aiProvider)}
                  </p>
                )}
              </div>
            ) : null}
          </div>

          <div className="border-border/40 flex flex-wrap items-center gap-2 border-t pt-3">
            <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
              Was this helpful?
            </span>
            {FEEDBACK_OPTIONS.map(({ type, label, icon: Icon }) => (
              <Button
                key={type}
                type="button"
                variant="ghost"
                size="xs"
                disabled={feedbackStatus === "submitting"}
                onClick={() => handleFeedback(type)}
                className={cn(
                  "gap-1",
                  selectedFeedback === type &&
                    feedbackStatus === "submitted" &&
                    "text-foreground bg-muted",
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {label}
              </Button>
            ))}
            {feedbackStatus === "error" && (
              <span className="text-loss text-xs">{feedbackError}</span>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
