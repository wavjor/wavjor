"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Compass, User, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";

/**
 * Settings & Onboarding V1 (Phase 7A) — exactly 4 sections per the master
 * rebuild prompt: Profile / Investment Preferences / Money Settings /
 * Notifications. Billing (previously a 5th tab) is deliberately no longer
 * linked here — not in this phase's scope, and this phase's own instruction
 * is "exactly 4 sections" — but `/settings/billing` itself is untouched,
 * still real and reachable directly, per this codebase's "leave unused
 * surfaces for a future cleanup call" convention rather than deleting a
 * working feature nothing here explicitly asked to remove.
 */
const tabs: Array<{ label: string; href: string; icon: LucideIcon }> = [
  { label: "Profile", href: "/settings/profile", icon: User },
  { label: "Investment Preferences", href: "/settings/investment-profile", icon: Compass },
  { label: "Money Settings", href: "/settings/money", icon: Wallet },
  { label: "Notifications", href: "/settings/security", icon: Bell },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Final Design Implementation Pass — `/settings` itself is now the
  // category-card home; the tab bar only makes sense once you're inside one
  // of the four categories it links to.
  const isHome = pathname === "/settings";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Manage your profile, investment preferences, money, and notifications."
      />
      {!isHome && (
        <nav className="bg-muted inline-flex w-fit flex-wrap items-center gap-1 rounded-lg p-1">
          {tabs.map((tab) => {
            const active = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "text-foreground/70 hover:text-foreground inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-all",
                  active && "bg-card text-foreground shadow-sm",
                )}
              >
                <tab.icon className="size-3.5 shrink-0" aria-hidden="true" />
                {tab.label}
              </Link>
            );
          })}
        </nav>
      )}
      {children}
    </div>
  );
}
