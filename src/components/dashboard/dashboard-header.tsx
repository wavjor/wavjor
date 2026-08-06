"use client";

import { useEffect, useState } from "react";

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
 * a plain real sentence computed server-side in `page.tsx` (market session
 * state + index sentiment) — this component never needs its own data fetch.
 */
export function DashboardHeader({ name, subtitle }: { name: string | null; subtitle: string }) {
  const [greeting, setGreeting] = useState("Welcome back");

  useEffect(() => {
    setGreeting(timeOfDayGreeting(new Date().getHours()));
  }, []);

  return (
    <header className="flex flex-col gap-2">
      <h1 className="font-heading text-foreground text-[26px] font-semibold tracking-tight sm:text-[30px]">
        {greeting}
        {name ? `, ${name}` : ""}.
      </h1>
      <p className="text-muted-foreground max-w-xl text-[15px] leading-relaxed">{subtitle}</p>
    </header>
  );
}
