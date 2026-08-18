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
import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type { RadarDetailState } from "@/features/radar-tracking/types";
import type { HumanActionPresentation } from "@/features/human-action-engine/presentation";

function ReasonSections({ presentation }: { presentation: HumanActionPresentation }) {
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
 * think this" content (per this phase's own instruction). The OPPORTUNITY
 * state shows the material transition's own explanation instead of a full
 * supporting/caution breakdown — that richer breakdown only exists on a
 * current-moment `HumanActionPresentation`, which `RadarOpportunityItem`
 * (built from a `DecisionTransition`, not a snapshot) doesn't carry; a
 * documented, honest scope line rather than an invented breakdown.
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
            <SheetHeader>
              <SheetTitle>
                {detail.item.symbol}
                {detail.item.presentation && ` — ${detail.item.presentation.label}`}
              </SheetTitle>
              {detail.item.presentation && (
                <SheetDescription>{detail.item.presentation.reason}</SheetDescription>
              )}
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4">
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
              </div>
              {detail.item.lastTransition && (
                <div className="flex flex-col gap-1">
                  <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
                    Plan change
                  </p>
                  <p className="text-foreground/85 text-sm">
                    {detail.item.lastTransition.subheadline} ·{" "}
                    {formatRelativeTime(detail.item.lastTransition.occurredAt)}
                  </p>
                </div>
              )}
              {detail.item.presentation && (
                <ReasonSections presentation={detail.item.presentation} />
              )}
            </div>
          </>
        )}

        {detail?.kind === "CANDIDATE" && (
          <>
            <SheetHeader>
              <SheetTitle>
                {detail.item.symbol}
                {detail.item.presentation && ` — ${detail.item.presentation.label}`}
              </SheetTitle>
              <SheetDescription>
                Last checked:{" "}
                {detail.item.lastCheckedAt
                  ? formatRelativeTime(detail.item.lastCheckedAt)
                  : "never"}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4">
              {detail.item.presentation ? (
                <ReasonSections presentation={detail.item.presentation} />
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
            <SheetHeader>
              <SheetTitle>{detail.item.symbol}</SheetTitle>
              <SheetDescription>{detail.item.transition.subheadline}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4">
              <p className={cn("text-sm font-semibold", HUMAN_ACTION_TONE_TEXT_CLASS.positive)}>
                Recommended: {HUMAN_ACTION_LABEL[detail.item.recommendedAction]}
              </p>
              <div className="flex flex-col gap-1.5">
                <p className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase">
                  Why I think this
                </p>
                <p className="text-foreground/85 text-sm leading-relaxed">{detail.item.reason}</p>
                <p className="text-foreground/70 text-sm">{detail.item.whyImportantLabel}</p>
              </div>
              <p className="text-muted-foreground/70 text-xs">
                Last change: {formatRelativeTime(detail.item.transition.occurredAt)}
              </p>
            </div>
            <SheetFooter>
              <AddToCandidatesButton symbol={detail.item.symbol} />
            </SheetFooter>
          </>
        )}

        {detail?.kind === "UNTRACKED_EVALUATED" && (
          <>
            <SheetHeader>
              <SheetTitle>
                {detail.symbol} — {detail.presentation.label}
              </SheetTitle>
              <SheetDescription>
                Radar&apos;s current evaluation — not yet tracked.
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4">
              <ReasonSections presentation={detail.presentation} />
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
