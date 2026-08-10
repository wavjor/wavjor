"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAlertsStore } from "@/stores/alerts-store";
import { dedupeByAlertName } from "@/components/dashboard/wavjor-watching-helpers";
import type { BackgroundIntelligenceItem } from "@/features/background-intelligence/types";

const MAX_ALERT_ROWS = 4;
const MAX_BACKGROUND_ROWS = 3;

type WatchRow = {
  key: string;
  label: string;
  sublabel: string;
  badgeLabel: string;
  href: string | null;
};

function rowFromBackgroundItem(item: BackgroundIntelligenceItem): WatchRow {
  return {
    key: item.id,
    label: item.title,
    sublabel: item.summary,
    badgeLabel: "Monitoring",
    href: item.href,
  };
}

/**
 * "Wavjor Is Watching" — rebuilt as an open, card-free monitoring strip
 * (was a boxed `<Card>`). Real active `alert_rules` via `useAlertsStore`
 * (hydrated from Supabase, same as every other store) — never fabricated
 * monitoring data. As of the Background Intelligence UX phase, also merges
 * in real WATCHING-tier `BackgroundIntelligenceItem`s (already computed
 * server-side, passed down as a prop — this component never fetches them
 * itself) so ongoing Signal/Radar monitoring shows up here too, not just
 * user-created alert rules. The dot uses the existing `animate-glow-pulse`
 * keyframe, same restrained 4s opacity breathe used for every other "this
 * is alive" indicator in the app, not a new blinking effect.
 */
export function WavjorWatching({
  className,
  backgroundItems = [],
}: {
  className?: string;
  backgroundItems?: BackgroundIntelligenceItem[];
}) {
  const rules = useAlertsStore((state) => state.rules);
  const activeRules = dedupeByAlertName(rules.filter((rule) => rule.enabled)).slice(
    0,
    MAX_ALERT_ROWS,
  );
  const backgroundRows = backgroundItems.slice(0, MAX_BACKGROUND_ROWS).map(rowFromBackgroundItem);
  const isEmpty = activeRules.length === 0 && backgroundRows.length === 0;

  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            Wavjor Is Watching
          </p>
          <p className="text-foreground/80 text-sm">I&apos;m keeping an eye on these for you.</p>
        </div>
        <Link
          href="/alerts"
          className="text-muted-foreground hover:text-foreground inline-flex shrink-0 items-center gap-1 text-sm font-medium transition-colors duration-200"
        >
          Manage
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>

      {isEmpty ? (
        <div className="border-border/40 flex flex-col items-start gap-3 border-t pt-5">
          <p className="text-muted-foreground text-sm">
            Nothing being watched yet — create a price or portfolio alert so Wavjor can start
            watching for you.
          </p>
          <Link href="/alerts" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Create alert
          </Link>
        </div>
      ) : (
        <div className="border-border/40 flex flex-col divide-y divide-[var(--border)]/40 border-t">
          {activeRules.map((rule, index) => (
            <div
              key={rule.id}
              style={{ animationDelay: `${index * 70}ms` }}
              className="animate-in fade-in flex items-center gap-3 py-3.5 duration-500"
            >
              <span className="relative flex size-2 shrink-0 items-center justify-center">
                <span
                  className="bg-intelligence/50 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
                  aria-hidden="true"
                />
                <span className="bg-intelligence relative size-1.5 rounded-full" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{rule.targetLabel}</p>
                <p className="text-muted-foreground truncate text-xs">{rule.metricLabel}</p>
              </div>
              <Badge variant={rule.triggeredToday ? "signal" : "outline"} className="shrink-0">
                {rule.triggeredToday ? "Triggered today" : "Monitoring"}
              </Badge>
            </div>
          ))}
          {backgroundRows.map((row, index) => {
            const content = (
              <>
                <span className="relative flex size-2 shrink-0 items-center justify-center">
                  <span
                    className="bg-intelligence/50 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
                    aria-hidden="true"
                  />
                  <span className="bg-intelligence relative size-1.5 rounded-full" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{row.label}</p>
                  <p className="text-muted-foreground truncate text-xs">{row.sublabel}</p>
                </div>
                <Badge variant="outline" className="shrink-0">
                  {row.badgeLabel}
                </Badge>
              </>
            );
            const rowClassName = "animate-in fade-in flex items-center gap-3 py-3.5 duration-500";
            return row.href ? (
              <Link
                key={row.key}
                href={row.href}
                style={{ animationDelay: `${(activeRules.length + index) * 70}ms` }}
                className={rowClassName}
              >
                {content}
              </Link>
            ) : (
              <div
                key={row.key}
                style={{ animationDelay: `${(activeRules.length + index) * 70}ms` }}
                className={rowClassName}
              >
                {content}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
