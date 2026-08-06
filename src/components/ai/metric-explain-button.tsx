"use client";

import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { explainMetricAction } from "@/features/ai-analysis/actions";
import type { AiMetricExplainInput, AiMetricExplanation } from "@/features/ai-analysis/types";

/**
 * AI Explain (Phase 6) — a small reusable trigger placed next to any
 * already-displayed metric label (P/E, diversification index, etc.).
 * Explicit generation only: nothing is fetched until the user actually
 * opens the popover — never on mount, never on every render — matching this
 * phase's "prefer explicit generation over automatic calls" cost guidance.
 * Fetches once per mount of this component (`hasFetched` guard) since
 * `explainMetric()`'s own long-TTL cache in `service.ts` already handles
 * repeat-open efficiency across different component instances/page loads;
 * this guard just avoids a redundant call if the same popover is closed and
 * reopened within one session.
 */
export function MetricExplainButton({ input }: { input: AiMetricExplainInput }) {
  const [explanation, setExplanation] = useState<AiMetricExplanation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);

  async function handleOpenChange(open: boolean) {
    if (!open || hasFetched) return;
    setHasFetched(true);
    setIsLoading(true);
    setError(null);
    const result = await explainMetricAction(input);
    if ("error" in result) {
      setError(result.error);
    } else {
      setExplanation(result.explanation);
    }
    setIsLoading(false);
  }

  return (
    <Popover onOpenChange={handleOpenChange}>
      <PopoverTrigger
        className="text-muted-foreground hover:text-gold focus-visible:ring-ring inline-flex size-3.5 shrink-0 items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-2"
        aria-label={`What does ${input.metricLabel} mean?`}
      >
        <Sparkles className="size-3" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start">
        <div className="mb-1.5 flex items-center gap-1.5">
          <Sparkles className="text-gold size-3.5 shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold">{input.metricLabel}</p>
        </div>
        {isLoading ? (
          <div className="flex items-center gap-2 py-1">
            <Loader2 className="text-muted-foreground size-3.5 animate-spin" aria-hidden="true" />
            <p className="text-muted-foreground text-xs">Generating explanation...</p>
          </div>
        ) : error ? (
          <p className="text-loss text-xs">{error}</p>
        ) : explanation ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-foreground/90 text-xs leading-relaxed">{explanation.explanation}</p>
            {explanation.whyItMatters && (
              <p className="text-muted-foreground text-xs leading-relaxed">
                {explanation.whyItMatters}
              </p>
            )}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
