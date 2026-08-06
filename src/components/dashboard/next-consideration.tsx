"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import { getWavjorIntelligenceAction } from "@/features/intelligence-engine/actions";
import { getForwardConsiderationsAction } from "@/features/personal-intelligence/actions";
import type {
  NextConsiderationCandidate,
  NextConsiderationCategory,
} from "@/features/intelligence-engine/brain/types";
import type {
  ForwardConsideration,
  ForwardConsiderationTopic,
} from "@/features/personal-intelligence/types";

const TOPIC_HREF: Record<ForwardConsiderationTopic, string> = {
  exposure: "/portfolio",
  cash: "/portfolio",
  scenario: "/ai-analysis",
};

const TOPIC_LINK_LABEL: Record<ForwardConsiderationTopic, string> = {
  exposure: "View allocation",
  cash: "View portfolio",
  scenario: "View scenario analysis",
};

/** Maps the Brain's own `NextConsiderationCategory` to a real, already-existing page — `NO_ACTION_NEEDED` deliberately has no entry (nothing to view). */
const BRAIN_CATEGORY_HREF: Partial<Record<NextConsiderationCategory, string>> = {
  REVIEW_EXPOSURE: "/portfolio",
  REVIEW_RISK: "/portfolio",
  INVESTIGATE: "/ai-analysis",
  COMPARE_SCENARIOS: "/ai-analysis",
  WAIT_FOR_EVIDENCE: "/ai-analysis",
  MONITOR: "/watchlist",
};

const BRAIN_CATEGORY_LINK_LABEL: Partial<Record<NextConsiderationCategory, string>> = {
  REVIEW_EXPOSURE: "View allocation",
  REVIEW_RISK: "View portfolio",
  INVESTIGATE: "View analysis",
  COMPARE_SCENARIOS: "View scenario analysis",
  WAIT_FOR_EVIDENCE: "View analysis",
  MONITOR: "View watchlist",
};

/** Buckets a real 0-100 urgency into the same three-tier "impact" label the pre-Brain `ForwardConsideration.impact` used — fixed, deterministic thresholds, never a fabricated category. */
function impactFromUrgency(urgency: number): "Low" | "Medium" | "High" {
  if (urgency >= 70) return "High";
  if (urgency >= 40) return "Medium";
  return "Low";
}

type DisplayConsideration = {
  key: string;
  title: string;
  impact: "Low" | "Medium" | "High";
  description: string;
  /** Real 0-100 — a portfolio/cash share for the pre-Brain fallback, or the Brain candidate's own confidence. Always a real number carried straight through, never invented. `null` hides the bar entirely (the Brain's honest "nothing needs attention" candidate has no percent to show). */
  percent: number | null;
  percentLabel: string;
  href: string | null;
  linkLabel: string | null;
};

function fromBrainCandidate(candidate: NextConsiderationCandidate): DisplayConsideration {
  return {
    key: candidate.id,
    title: candidate.headline,
    impact: impactFromUrgency(candidate.urgency),
    description: candidate.rationale,
    percent: candidate.category === "NO_ACTION_NEEDED" ? null : candidate.confidence,
    percentLabel: "Confidence",
    href: BRAIN_CATEGORY_HREF[candidate.category] ?? null,
    linkLabel: BRAIN_CATEGORY_LINK_LABEL[candidate.category] ?? null,
  };
}

function fromForwardConsideration(consideration: ForwardConsideration): DisplayConsideration {
  return {
    key: consideration.topic,
    title: consideration.title,
    impact: consideration.impact,
    description: consideration.description,
    percent: consideration.percent,
    percentLabel: "",
    href: TOPIC_HREF[consideration.topic],
    linkLabel: TOPIC_LINK_LABEL[consideration.topic],
  };
}

/**
 * "Your Next Consideration" — as of the Brain integration, the featured item
 * is the Wavjor Intelligence Brain's own single selected
 * `NextConsiderationCandidate` (`getWavjorIntelligenceAction()` ->
 * `context.brain.nextConsideration`, the Next Consideration Pipeline) rather
 * than the pre-Brain `getForwardConsiderations()` exposure/cash/scenario
 * heuristic — the Brain's own selection already reasons over conflicts,
 * compounding risk, and real evidence gaps, a strictly richer signal. An
 * explicit `NO_ACTION_NEEDED` candidate is shown as-is (an honest "nothing
 * needs your attention" message), not hidden — the Brain's own design
 * distinguishes that from "no signal at all" (`candidate === null`).
 *
 * Falls back to the exact pre-Brain `getForwardConsiderationsAction()`
 * behavior (including its multi-item "rest" list) whenever
 * `context.brain` is `null` or the primary action itself errors — the one
 * case Brain execution unexpectedly failed — so this section never goes
 * blank just because the Brain did.
 */
export function NextConsideration({ className }: { className?: string } = {}) {
  const { holdings, cashBalance, exchangeRates } = useLivePortfolio();
  const [featured, setFeatured] = useState<DisplayConsideration | null>(null);
  const [rest, setRest] = useState<DisplayConsideration[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasContent, setHasContent] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    async function load() {
      const result = await getWavjorIntelligenceAction();

      if (!cancelled && !("error" in result) && result.context.brain) {
        const candidate = result.context.brain.nextConsideration;
        if (candidate) {
          setFeatured(fromBrainCandidate(candidate));
          setRest([]);
          setHasContent(true);
        } else {
          setHasContent(false);
        }
        setIsLoading(false);
        return;
      }

      // Brain unavailable (action error, or `context.brain === null` because
      // `runBrain()` itself unexpectedly threw) — fall back to the exact
      // pre-Brain heuristic, unchanged.
      const fallback = await getForwardConsiderationsAction({
        holdings,
        cashBalance,
        exchangeRates,
        watchlistSymbols: [],
      });
      if (cancelled) return;
      if (!("error" in fallback) && fallback.considerations.length > 0) {
        const [first, ...others] = fallback.considerations;
        setFeatured(fromForwardConsideration(first));
        setRest(others.map(fromForwardConsideration));
        setHasContent(true);
      } else {
        setHasContent(false);
      }
      setIsLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [holdings, cashBalance, exchangeRates]);

  if (isLoading) {
    return (
      <section className={cn("flex flex-col gap-4", className)}>
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-24 w-full" />
      </section>
    );
  }

  if (!hasContent || !featured) {
    return null;
  }

  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
        Your next consideration
      </p>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-10">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-baseline gap-3">
            <span className="text-foreground text-lg font-semibold">{featured.title}</span>
            <span
              className={cn(
                "text-xs font-semibold tracking-wide uppercase",
                featured.impact === "High" && "text-loss",
                featured.impact === "Medium" && "text-foreground/70",
                featured.impact === "Low" && "text-muted-foreground",
              )}
            >
              {featured.impact}
            </span>
          </div>
          <p className="text-muted-foreground max-w-lg text-sm leading-relaxed">
            {featured.description}
          </p>
          {featured.href && featured.linkLabel && (
            <Link
              href={featured.href}
              className="text-intelligence mt-1 inline-flex items-center gap-1.5 text-sm font-semibold"
            >
              {featured.linkLabel}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {featured.percent !== null && (
          <div className="flex w-full shrink-0 flex-col gap-2 sm:w-44">
            <div className="flex items-baseline justify-between gap-2 sm:justify-end">
              {featured.percentLabel && (
                <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                  {featured.percentLabel}
                </span>
              )}
              <span className="font-heading text-foreground text-3xl font-semibold tabular-nums">
                {featured.percent.toFixed(0)}%
              </span>
            </div>
            <div className="bg-foreground/10 h-2 w-full overflow-hidden rounded-full">
              <div
                className="from-primary to-intelligence shadow-glow-intelligence h-full rounded-full bg-linear-to-r transition-[width] duration-700 ease-out"
                style={{ width: `${Math.min(100, featured.percent)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {rest.length > 0 && (
        <div className="border-border/40 flex flex-col gap-3 border-t pt-4">
          {rest.map((consideration) => (
            <div key={consideration.key} className="flex items-baseline justify-between gap-4">
              <span className="text-foreground/80 text-sm font-medium">{consideration.title}</span>
              <span className="text-muted-foreground max-w-sm truncate text-xs">
                {consideration.description}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
