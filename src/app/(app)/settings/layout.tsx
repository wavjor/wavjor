"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, CreditCard, Shield, User, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";

const tabs: Array<{ label: string; href: string; icon: LucideIcon }> = [
  { label: "Profile", href: "/settings/profile", icon: User },
  { label: "Investment Profile", href: "/settings/investment-profile", icon: Compass },
  { label: "Billing & Plans", href: "/settings/billing", icon: CreditCard },
  { label: "Security & Notifications", href: "/settings/security", icon: Shield },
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
        description="Manage your account, billing, and security preferences."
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
