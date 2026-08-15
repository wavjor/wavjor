import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Compass, CreditCard, Shield, User, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

const CATEGORIES: Array<{ label: string; href: string; icon: LucideIcon; description: string }> = [
  {
    label: "Profile",
    href: "/settings/profile",
    icon: User,
    description: "Your name, language, and account deletion.",
  },
  {
    label: "Investment Profile",
    href: "/settings/investment-profile",
    icon: Compass,
    description: "How Wavjor tailors decisions to your goals and risk tolerance.",
  },
  {
    label: "Billing & Plans",
    href: "/settings/billing",
    icon: CreditCard,
    description: "Your current plan and payment details.",
  },
  {
    label: "Security & Notifications",
    href: "/settings/security",
    icon: Shield,
    description: "Password, sessions, and alert preferences.",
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
                <span className="text-muted-foreground text-sm leading-relaxed">{category.description}</span>
              </div>
              <ChevronRight className="text-muted-foreground/50 mt-1 size-4 shrink-0" aria-hidden="true" />
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
}
