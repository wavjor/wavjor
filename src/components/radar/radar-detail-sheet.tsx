"use client";

import { useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency, formatPercent, formatRelativeTime } from "@/lib/utils";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { addWatchlistSymbol, removeWatchlistSymbol } from "@/features/watchlist/actions";
import { HUMAN_ACTION_LABEL, type HumanAction } from "@/features/human-action-engine/types";
import { HUMAN_ACTION_RECOMMENDATION_SENTENCE } from "@/features/human-action-engine/presentation";
import type { RadarDetailState } from "@/features/radar-tracking/types";
import type {
  HumanActionPresentation,
  HumanActionTone,
} from "@/features/human-action-engine/presentation";

/**
 * Radar Detail Blueprint Parity (Product Shell / Legacy Cleanup Pass) — the
 * approved information chain, strongest to calmest: decision summary ->
 * recommended -> position/change/update -> why I think this -> the main
 * points influencing the decision -> what would change this plan. No
 * separate "evidence" section (cancelled previously, per this pass's own
 * instruction) — reasoning lives inside "why"/"influencing points" only.
 */

function DecisionSummary({
  symbol,
  action,
  tone,
}: {
  symbol: string;
  action: HumanAction | null;
  tone: HumanActionTone;
}) {
  return (
    <SheetHeader>
      <SheetTitle className="text-xl">
        <span className="text-foreground">{symbol}</span>
        {action && (
          <>
            {" — "}
            <span className={HUMAN_ACTION_TONE_TEXT_CLASS[tone]}>
              {HUMAN_ACTION_LABEL[action].toUpperCase()}
            </span>
          </>
        )}
      </SheetTitle>
    </SheetHeader>
  );
}

function RecommendedSection({ action, tone }: { action: HumanAction; tone: HumanActionTone }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
        Recommended
      </p>
      <p className={cn("text-base font-semibold", HUMAN_ACTION_TONE_TEXT_CLASS[tone])}>
        {HUMAN_ACTION_RECOMMENDATION_SENTENCE[action]}
      </p>
    </div>
  );
}

function ReasoningSections({ presentation }: { presentation: HumanActionPresentation }) {
  const hasFactors =
    presentation.supportingReasons.length > 0 || presentation.cautionReasons.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
          Why I think this
        </p>
        <span className="text-foreground/60 border-border/50 w-fit rounded-full border px-2 py-0.5 text-[11px]">
          {presentation.decisionBasisLabel}
        </span>
        <p className="text-foreground/85 text-sm leading-relaxed">{presentation.reason}</p>
        {presentation.stabilityStatusLabel && (
          <p className="text-muted-foreground/80 text-xs italic">
            {presentation.stabilityStatusLabel}
          </p>
        )}
      </div>

      {hasFactors && (
        <div className="flex flex-col gap-1.5">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
            What&apos;s influencing this decision
          </p>
          {presentation.supportingReasons.length > 0 && (
            <ul className="flex flex-col gap-1 pl-4 text-sm leading-relaxed">
              {presentation.supportingReasons.map((reason) => (
                <li key={reason} className="text-foreground/75 list-disc">
                  {reason}
                </li>
              ))}
            </ul>
          )}
          {presentation.cautionReasons.length > 0 && (
            <ul className="flex flex-col gap-1 pl-4 text-sm leading-relaxed">
              {presentation.cautionReasons.map((reason) => (
                <li key={reason} className="text-action-wait list-disc">
                  {reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {presentation.whatWouldChange.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
            What would change this plan
          </p>
          <ul className="flex flex-col gap-1 pl-4 text-sm leading-relaxed">
            {presentation.whatWouldChange.map((point) => (
              <li key={point} className="text-foreground/75 list-disc">
                {point}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function AddToCandidatesButton({ symbol }: { symbol: string }) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      const result = await addWatchlistSymbol({ symbol });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${symbol} added to candidates`, {
        description: "Radar will track it regularly from now on.",
      });
    });
  }

  return (
    <Button onClick={handleClick} disabled={isPending}>
      {isPending ? "Adding..." : "Add to candidates"}
    </Button>
  );
}

function RemoveFromCandidatesButton({ symbol }: { symbol: string }) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      const result = await removeWatchlistSymbol({ symbol });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${symbol} removed from candidates`);
    });
  }

  return (
    <Button variant="outline" onClick={handleClick} disabled={isPending}>
      {isPending ? "Removing..." : "Remove from candidates"}
    </Button>
  );
}

/**
 * Radar Experience V1 (Phase 4) — the one detail structure shared by all
 * five states (owned/candidate/opportunity/untracked-evaluated/untracked-
 * unevaluated), copy adapted per state. URL (`?symbol=`) is the source of
 * truth for open/closed — `detail` is resolved server-side by `page.tsx`
 * (`getRadarDetailState`), never re-fetched client-side, so closing/opening
 * always reflects a fresh server read, never stale client state.
 *
 * Deliberately no separate "evidence" section — `HumanActionPresentation`'s
 * `reason`/`supportingReasons`/`cautionReasons` IS the complete "why I
 * think this" + "what's influencing this" content (per this phase's own
 * instruction, reaffirmed by the Product Shell / Legacy Cleanup Pass).
 */
export function RadarDetailSheet({ detail }: { detail: RadarDetailState | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const symbol = searchParams.get("symbol");
  const open = Boolean(symbol);

  function handleOpenChange(next: boolean) {
    if (!next) router.push("/radar");
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent className="overflow-y-auto">
        {open && !detail && (
          <SheetHeader>
            <SheetTitle>{symbol}</SheetTitle>
            <SheetDescription>Radar detail isn&apos;t available right now.</SheetDescription>
          </SheetHeader>
        )}

        {detail?.kind === "OWNED" && (
          <>
            <DecisionSummary
              symbol={detail.item.symbol}
              action={detail.item.action}
              tone={detail.item.presentation?.tone ?? "neutral"}
            />
            {detail.item.presentation && (
              <SheetDescription className="px-4">
                {detail.item.presentation.reason}
              </SheetDescription>
            )}
            <div className="flex flex-col gap-4 px-4">
              {detail.item.presentation && (
                <RecommendedSection
                  action={detail.item.presentation.action}
                  tone={detail.item.presentation.tone}
                />
              )}

              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
                  Position
                </p>
                <p className="text-foreground/85 text-sm tabular-nums">
                  {formatCurrency(detail.item.position.value)} ·{" "}
                  {detail.item.position.weightPercent.toFixed(1)}% ·{" "}
                  <span className={detail.item.position.pnlValue >= 0 ? "text-gain" : "text-loss"}>
                    {detail.item.position.pnlValue >= 0 ? "+" : ""}
                    {formatCurrency(detail.item.position.pnlValue)} (
                    {formatPercent(detail.item.position.pnlPercent)})
                  </span>
                </p>
                {detail.item.lastTransition && (
                  <p className="text-foreground/85 text-sm">
                    Plan change: {detail.item.lastTransition.subheadline}
                  </p>
                )}
                {(detail.item.lastTransition?.occurredAt ?? detail.item.lastEvaluatedAt) && (
                  <p className="text-muted-foreground/70 text-xs">
                    Last updated:{" "}
                    {formatRelativeTime(
                      detail.item.lastTransition?.occurredAt ?? detail.item.lastEvaluatedAt!,
                    )}
                  </p>
                )}
              </div>

              {detail.item.presentation && (
                <ReasoningSections presentation={detail.item.presentation} />
              )}
            </div>
          </>
        )}

        {detail?.kind === "CANDIDATE" && (
          <>
            <DecisionSummary
              symbol={detail.item.symbol}
              action={detail.item.action}
              tone={detail.item.presentation?.tone ?? "neutral"}
            />
            <SheetDescription className="px-4">
              Last checked:{" "}
              {detail.item.lastCheckedAt ? formatRelativeTime(detail.item.lastCheckedAt) : "never"}
            </SheetDescription>
            <div className="flex flex-col gap-4 px-4">
              {detail.item.presentation ? (
                <>
                  <RecommendedSection
                    action={detail.item.presentation.action}
                    tone={detail.item.presentation.tone}
                  />
                  <ReasoningSections presentation={detail.item.presentation} />
                </>
              ) : (
                <p className="text-muted-foreground text-sm">
                  Radar hasn&apos;t evaluated this symbol yet.
                </p>
              )}
            </div>
            <SheetFooter>
              <RemoveFromCandidatesButton symbol={detail.item.symbol} />
            </SheetFooter>
          </>
        )}

        {detail?.kind === "OPPORTUNITY" && (
          <>
            <DecisionSummary
              symbol={detail.item.symbol}
              action={detail.item.recommendedAction}
              tone={detail.item.presentation?.tone ?? "positive"}
            />
            <SheetDescription className="px-4">
              {detail.item.transition.subheadline}
            </SheetDescription>
            <div className="flex flex-col gap-4 px-4">
              <RecommendedSection
                action={detail.item.recommendedAction}
                tone={detail.item.presentation?.tone ?? "positive"}
              />

              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
                  Plan change
                </p>
                <p className="text-foreground/85 text-sm">{detail.item.transition.subheadline}</p>
                <p className="text-muted-foreground/70 text-xs">
                  Last updated: {formatRelativeTime(detail.item.transition.occurredAt)}
                </p>
              </div>

              {detail.item.presentation ? (
                <ReasoningSections presentation={detail.item.presentation} />
              ) : (
                <div className="flex flex-col gap-1.5">
                  <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
                    Why I think this
                  </p>
                  <p className="text-foreground/85 text-sm leading-relaxed">{detail.item.reason}</p>
                  <p className="text-foreground/70 text-sm">{detail.item.whyImportantLabel}</p>
                </div>
              )}
            </div>
            <SheetFooter>
              <AddToCandidatesButton symbol={detail.item.symbol} />
            </SheetFooter>
          </>
        )}

        {detail?.kind === "UNTRACKED_EVALUATED" && (
          <>
            <DecisionSummary
              symbol={detail.symbol}
              action={detail.presentation.action}
              tone={detail.presentation.tone}
            />
            <SheetDescription className="px-4">
              Radar&apos;s current evaluation — not yet tracked.
            </SheetDescription>
            <div className="flex flex-col gap-4 px-4">
              <RecommendedSection
                action={detail.presentation.action}
                tone={detail.presentation.tone}
              />
              <ReasoningSections presentation={detail.presentation} />
            </div>
            <SheetFooter>
              <AddToCandidatesButton symbol={detail.symbol} />
            </SheetFooter>
          </>
        )}

        {detail?.kind === "UNTRACKED_UNEVALUATED" && (
          <>
            <SheetHeader>
              <SheetTitle>{detail.symbol}</SheetTitle>
              <SheetDescription>Radar hasn&apos;t evaluated this symbol yet.</SheetDescription>
            </SheetHeader>
            <div className="px-4">
              <p className="text-muted-foreground text-sm">
                Add it to your candidates and Radar will start tracking it regularly.
              </p>
            </div>
            <SheetFooter>
              <AddToCandidatesButton symbol={detail.symbol} />
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
