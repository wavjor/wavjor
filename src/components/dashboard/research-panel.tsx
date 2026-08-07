"use client";

import { useEffect, useState } from "react";
import { FlaskConical, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  getResearchStatusForFindingAction,
  startResearchForFindingAction,
} from "@/features/research-engine/actions";
import { explainResearchResultAction } from "@/features/ai-analysis/actions";
import { getAiDisclaimer } from "@/features/ai-analysis/types";
import type { ResearchResult } from "@/features/research-engine/types";

type PanelStatus = "checking" | "not-eligible" | "not-started" | "starting" | "available" | "error";

const STATUS_LABEL: Record<ResearchResult["status"], string> = {
  COMPLETED: "Completed",
  PARTIAL: "Partial",
  INSUFFICIENT_EVIDENCE: "Insufficient evidence",
  CONFLICTING_EVIDENCE: "Conflicting evidence",
  FAILED: "Failed",
};

const STATUS_TONE: Record<ResearchResult["status"], string> = {
  COMPLETED: "text-gain",
  PARTIAL: "text-muted-foreground",
  INSUFFICIENT_EVIDENCE: "text-muted-foreground",
  CONFLICTING_EVIDENCE: "text-loss",
  FAILED: "text-loss",
};

/**
 * Phase 2C.3 — the Research Engine's UI surface inside the intelligence
 * detail drawer. Reads status via `getResearchStatusForFindingAction()`
 * (read-only, never triggers a collection run) whenever the drawer opens
 * on an eligible finding — this is deliberately NOT "auto-running research,"
 * only checking whether a prior run's cached result already exists, matching
 * this module's own doc comment in `research-engine/service.ts`
 * (`peekCachedResearchResult`). Actually starting a collection run only ever
 * happens from the explicit "Research this" button click
 * (`startResearchForFindingAction`), same "explicit generation only, never
 * automatic" cost discipline `IntelligenceSignalDrawer`'s own "Explain with
 * AI" button already established. Every status
 * (COMPLETED/PARTIAL/INSUFFICIENT_EVIDENCE/CONFLICTING_EVIDENCE) renders
 * honestly — none is hidden or reframed as success.
 */
export function ResearchPanel({
  findingId,
  eligible,
  open,
}: {
  findingId: string;
  eligible: boolean;
  open: boolean;
}) {
  const [status, setStatus] = useState<PanelStatus>(eligible ? "checking" : "not-eligible");
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiProvider, setAiProvider] = useState<"deterministic" | "openai" | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isExplaining, setIsExplaining] = useState(false);
  const [hasRequestedAi, setHasRequestedAi] = useState(false);

  useEffect(() => {
    setAiExplanation(null);
    setAiProvider(null);
    setAiError(null);
    setIsExplaining(false);
    setHasRequestedAi(false);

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

    getResearchStatusForFindingAction(findingId).then((response) => {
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

  async function handleStartResearch() {
    setStatus("starting");
    setError(null);
    const response = await startResearchForFindingAction(findingId);
    if ("error" in response) {
      setStatus("error");
      setError(response.error);
      return;
    }
    setResult(response.result);
    setStatus("available");
  }

  async function handleExplainWithAi() {
    if (!result || hasRequestedAi) return;
    setHasRequestedAi(true);
    setIsExplaining(true);
    setAiError(null);

    const response = await explainResearchResultAction({
      question: result.question,
      status: result.status,
      evidenceSummary: result.evidenceSummary,
      confidenceTier: result.confidence.tier,
      sourceCount: result.sourceCount,
      independentSourceCount: result.independentSourceCount,
      contradictions: result.contradictions.map((contradiction) => ({
        kind: contradiction.kind,
        description: contradiction.description,
      })),
      hypotheses: result.hypotheses.map((hypothesis) => ({
        statement: hypothesis.statement,
        status: hypothesis.status,
        confidence: hypothesis.confidence,
      })),
      missingEvidenceTypes: result.missingEvidenceTypes,
    });

    if ("error" in response) {
      setAiError(response.error);
    } else {
      setAiExplanation(response.explanation.explanation);
      setAiProvider(response.explanation.provider);
    }
    setIsExplaining(false);
  }

  if (status === "not-eligible") return null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] uppercase">
        <FlaskConical className="size-3.5" aria-hidden="true" />
        Research
      </p>

      {status === "checking" ? (
        <div className="flex items-center gap-2 py-1">
          <Loader2 className="text-muted-foreground size-3.5 animate-spin" aria-hidden="true" />
          <p className="text-muted-foreground text-xs">Checking research status...</p>
        </div>
      ) : status === "not-started" ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleStartResearch}
          className="w-fit gap-1.5"
        >
          <FlaskConical className="size-3.5" aria-hidden="true" />
          Research this
        </Button>
      ) : status === "starting" ? (
        <div className="flex items-center gap-2 py-1">
          <Loader2 className="text-muted-foreground size-3.5 animate-spin" aria-hidden="true" />
          <p className="text-muted-foreground text-xs">Researching...</p>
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
                Sources
              </span>
              <span className="text-foreground text-sm font-semibold tabular-nums">
                {result.sourceCount} ({result.independentSourceCount} independent)
              </span>
            </div>
          </div>

          <p className="text-foreground/90 text-sm leading-relaxed">{result.evidenceSummary}</p>

          {result.hypotheses.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                Alternative explanations
              </p>
              <ul className="flex flex-col gap-1.5">
                {result.hypotheses.map((hypothesis) => (
                  <li
                    key={hypothesis.hypothesisId}
                    className="text-muted-foreground text-xs leading-relaxed"
                  >
                    <span className="text-foreground/90 font-medium">{hypothesis.statement}</span> —{" "}
                    {hypothesis.status} ({hypothesis.confidence}/100)
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.contradictions.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-loss text-[10px] font-semibold tracking-[0.14em] uppercase">
                Contradictions found — neither side is resolved as correct
              </p>
              <ul className="flex flex-col gap-1.5">
                {result.contradictions.map((contradiction) => (
                  <li
                    key={contradiction.contradictionId}
                    className="text-muted-foreground text-xs leading-relaxed"
                  >
                    {contradiction.description}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.missingEvidenceTypes.length > 0 && (
            <p className="text-muted-foreground text-xs">
              Still missing: {result.missingEvidenceTypes.join(", ")}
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
        </div>
      ) : null}
    </div>
  );
}
