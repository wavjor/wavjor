import { buildGreeting } from "@/features/radar-tracking/greeting";

/** Today Experience V1 (Phase 5) — the landing greeting, no decorative subtitle. */
export function TodayGreeting({ name }: { name: string | null }) {
  const greeting = buildGreeting(new Date().getHours());
  const firstName = name?.split(" ")[0];

  return (
    <p className="font-heading text-foreground text-2xl font-semibold sm:text-3xl">
      {greeting}
      {firstName ? `, ${firstName}` : ""} — here&apos;s what I&apos;ve prepared for you today.
    </p>
  );
}
