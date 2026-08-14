"use client";

import { useEffect, useState } from "react";
import { WavjorActivityIndicator } from "@/components/dashboard/wavjor-activity-indicator";
import type { WavjorActivityStatus } from "@/features/always-on-status/types";

function timeOfDayGreeting(hour: number): string {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * The Dashboard's open, card-free personal greeting — no boxed `PageHeader`,
 * just typography and restrained spacing per the rebuild's "card philosophy"
 * (section 24). Client-only for the greeting word so it reflects the
 * visitor's real local time (a server-computed greeting could easily be
 * wrong — the server's clock isn't the user's timezone); renders a neutral
 * "Welcome back" for the very first paint and swaps in the time-aware
 * greeting after mount, same hydration-mismatch-avoidance pattern as
 * `theme-toggle.tsx`'s `mounted` guard elsewhere in this app. `subtitle` is
 * a plain real sentence computed server-side in `page.tsx` (multi-market
 * session state + index sentiment) — this component never needs its own
 * data fetch. `activityStatus` (Always-On Fix V1) is the one global
 * "is Wavjor actually checking on me" indicator — see
 * `wavjor-activity-indicator.tsx`'s own doc comment for why this replaces
 * the four previously-duplicated per-section freshness labels.
 */
export function DashboardHeader({
  name,
  subtitle,
  activityStatus,
}: {
  name: string | null;
  subtitle: string;
  activityStatus: WavjorActivityStatus;
}) {
  const [greeting, setGreeting] = useState("Welcome back");

  useEffect(() => {
    setGreeting(timeOfDayGreeting(new Date().getHours()));
  }, []);

  return (
    <header className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="font-heading text-foreground text-[26px] font-semibold tracking-tight sm:text-[30px]">
          {greeting}
          {name ? `, ${name}` : ""}.
        </h1>
        <WavjorActivityIndicator status={activityStatus} />
      </div>
      <p className="text-muted-foreground max-w-xl text-[15px] leading-relaxed">{subtitle}</p>
    </header>
  );
}
