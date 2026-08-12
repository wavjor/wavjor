"use client";

import Link from "next/link";
import { Bell, Eye, PieChart, Search, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/ui-store";

const ACTION_CLASS =
  "border-border/50 hover:border-border/90 text-muted-foreground hover:text-foreground flex flex-col items-center gap-2 rounded-xl border py-4 text-xs font-medium transition-colors duration-200 hover:bg-white/[0.02]";

function QuickActionButton({
  icon: Icon,
  label,
  onClick,
  href,
}: {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  href?: string;
}) {
  if (href) {
    return (
      <Link href={href} className={ACTION_CLASS}>
        <Icon className="size-4" aria-hidden="true" />
        {label}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={ACTION_CLASS}>
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * A compact, open utility strip — the one non-intelligence section on the
 * Dashboard, deliberately plainer than the six locked sections above it (no
 * section eyebrow copy beyond the label, no findings, just navigation).
 * Every action routes to an existing page or behavior — no new routes.
 * "Search asset" opens the same global ⌘K command palette (`GlobalSearch`,
 * mounted in the topbar) rather than a new search implementation.
 */
export function QuickActions({ className }: { className?: string } = {}) {
  const setSearchOpen = useUIStore((state) => state.setSearchOpen);

  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
        Quick actions
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <QuickActionButton
          icon={Search}
          label="Search asset"
          onClick={() => setSearchOpen(true)}
        />
        <QuickActionButton icon={Eye} label="Watchlist" href="/watchlist" />
        <QuickActionButton icon={PieChart} label="Portfolio" href="/portfolio" />
        <QuickActionButton icon={Bell} label="Smart alerts" href="/alerts" />
      </div>
    </section>
  );
}
