"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAlertsStore } from "@/stores/alerts-store";

const MAX_ROWS = 4;

/**
 * "Wavjor Is Watching" — rebuilt as an open, card-free monitoring strip
 * (was a boxed `<Card>`). Real active `alert_rules` via `useAlertsStore`
 * (hydrated from Supabase, same as every other store) — never fabricated
 * monitoring data. The dot uses the existing `animate-glow-pulse` keyframe,
 * same restrained 4s opacity breathe used for every other "this is alive"
 * indicator in the app, not a new blinking effect.
 */
export function WavjorWatching({ className }: { className?: string }) {
  const rules = useAlertsStore((state) => state.rules);
  const activeRules = rules.filter((rule) => rule.enabled).slice(0, MAX_ROWS);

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

      {activeRules.length === 0 ? (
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
        </div>
      )}
    </section>
  );
}
