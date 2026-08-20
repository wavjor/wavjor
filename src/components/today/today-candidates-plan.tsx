import Link from "next/link";
import { cn } from "@/lib/utils";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import type { RadarCandidateItem } from "@/features/radar-tracking/types";

/**
 * Today Experience V1 (Phase 5) — "Candidates worth a look," Layer 2 of
 * Today's Plan. Same family as `TodayPortfolioPlan`, deliberately lighter
 * emphasis (smaller text, no position line — these are unowned) via
 * `opacity-90`/muted styling rather than a visually competing section.
 *
 * Product Shell / Legacy Cleanup Pass — rows open the same Radar Detail
 * sheet (`/radar?symbol=`) as everything else; the section link deep-links
 * to Radar's Candidates column (`?section=candidates`).
 */
export function TodayCandidatesPlan({
  items,
  totalCandidatesEligible,
}: {
  items: RadarCandidateItem[];
  totalCandidatesEligible: number;
}) {
  return (
    <section className="border-border/40 flex flex-col gap-4 border-t pt-6">
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
        Candidates worth a look
      </p>

      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          Radar isn&apos;t suggesting a new opportunity today — it keeps scanning the market.
        </p>
      ) : (
        <div className="flex flex-col opacity-90">
          {items.map((item) => (
            <Link
              key={item.symbol}
              href={`/radar?symbol=${encodeURIComponent(item.symbol)}`}
              className="border-border/30 hover:bg-muted/30 focus-visible:ring-primary/40 flex flex-col gap-1 border-b py-3 outline-none first:pt-0 last:border-b-0 focus-visible:ring-2"
            >
              <p className="flex items-baseline gap-1.5">
                <span className="text-foreground text-sm font-semibold">{item.symbol}</span>
                {item.presentation && (
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      HUMAN_ACTION_TONE_TEXT_CLASS[item.presentation.tone],
                    )}
                  >
                    {item.presentation.label}
                  </span>
                )}
              </p>
              {item.presentation && (
                <p className="text-muted-foreground text-xs leading-relaxed">
                  {item.presentation.reason}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}

      {totalCandidatesEligible > items.length && (
        <Link
          href="/radar?section=candidates"
          className="text-gold w-fit text-xs font-semibold hover:underline"
        >
          See all candidates
        </Link>
      )}
    </section>
  );
}
