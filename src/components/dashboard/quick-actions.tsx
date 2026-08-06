"use client";

import Link from "next/link";
import { Bell, Eye, PieChart, Search, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/ui-store";

const ACTION_CLASS = cn(buttonVariants({ variant: "outline" }), "h-auto flex-col gap-2 py-4");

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
        <Icon className="size-5" aria-hidden="true" />
        {label}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={ACTION_CLASS}>
      <Icon className="size-5" aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * Every action routes to an existing page or behavior — no new routes.
 * "Search asset" opens the same global ⌘K command palette (`GlobalSearch`,
 * mounted in the topbar) rather than a new search implementation.
 */
export function QuickActions() {
  const setSearchOpen = useUIStore((state) => state.setSearchOpen);

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Quick actions</CardTitle>
        <CardDescription>Jump straight into what you do most.</CardDescription>
      </CardHeader>
      <CardContent>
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
      </CardContent>
    </Card>
  );
}
