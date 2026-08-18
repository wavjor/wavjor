import type { Metadata } from "next";
import Link from "next/link";
import { Bell, ChevronRight, Compass, User, Wallet, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

/** Settings & Onboarding V1 (Phase 7A) — exactly the 4 sections `settings/layout.tsx`'s tab bar also links to; see that file's own comment for why Billing isn't one of them anymore. */
const CATEGORIES: Array<{ label: string; href: string; icon: LucideIcon; description: string }> = [
  {
    label: "Profile",
    href: "/settings/profile",
    icon: User,
    description: "Your name, email, and preferred currency.",
  },
  {
    label: "Investment Preferences",
    href: "/settings/investment-profile",
    icon: Compass,
    description: "How Wavjor tailors decisions to your goals, risk, and position sizing.",
  },
  {
    label: "Money Settings",
    href: "/settings/money",
    icon: Wallet,
    description: "Your cash, reserved cash, and deployable cash.",
  },
  {
    label: "Notifications",
    href: "/settings/security",
    icon: Bell,
    description: "What Wavjor should notify you about.",
  },
];

/**
 * Final Design Implementation Pass — Settings' own home: a category-card
 * grid, not the giant single-page form the old landing (a redirect straight
 * into Profile) implied. Each category still routes to its own existing,
 * untouched page — this adds a real front door, not a rewrite of what's
 * behind each door.
 */
export default function SettingsPage() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {CATEGORIES.map((category) => (
        <Link key={category.href} href={category.href}>
          <Card className="hover:border-primary/30 h-full transition-colors duration-200">
            <CardContent className="flex items-start gap-3">
              <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
                <category.icon className="size-4" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-foreground text-sm font-semibold">{category.label}</span>
                <span className="text-muted-foreground text-sm leading-relaxed">
                  {category.description}
                </span>
              </div>
              <ChevronRight
                className="text-muted-foreground/50 mt-1 size-4 shrink-0"
                aria-hidden="true"
              />
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
}
