"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { navItems, PRIMARY_NAV_COUNT, type NavItem } from "@/components/layout/nav-items";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const ADMIN_NAV_ITEM: NavItem = {
  label: "Admin Panel",
  labelKey: "adminPanel",
  href: "/admin",
  icon: ShieldCheck,
};

export function NavList({
  collapsed = false,
  onNavigate,
  isAdmin = false,
  className,
  excludeHrefs,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  /** Appends the Admin Panel link — only ever true for `profiles.admin_role IN ('admin', 'super_admin')`, decided server-side in `(app)/layout.tsx`, never derived client-side. */
  isAdmin?: boolean;
  className?: string;
  /** Mobile "More" sheet — hides the destinations the bottom nav already shows, so nothing appears twice. */
  excludeHrefs?: string[];
}) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const withAdmin = isAdmin ? [...navItems, ADMIN_NAV_ITEM] : navItems;
  const visibleItems = excludeHrefs
    ? withAdmin.filter((item) => !excludeHrefs.includes(item.href))
    : withAdmin;

  // Product Shell / Legacy Cleanup Pass — the approved primary set is
  // exactly `navItems.slice(0, PRIMARY_NAV_COUNT)` (Today/Radar/Portfolio/
  // Assets/History/Settings); everything else (News, Smart Alerts, Admin
  // Panel) is a real, still-working route that must stay reachable but read
  // as visually secondary — a subtle divider + reduced emphasis, never the
  // same weight as the six primary destinations (this is what production
  // screenshots were missing: every item rendered identically).
  const secondaryHrefs = new Set(
    navItems
      .slice(PRIMARY_NAV_COUNT)
      .map((item) => item.href)
      .concat(ADMIN_NAV_ITEM.href),
  );
  let dividerDrawn = false;

  const items = visibleItems.flatMap((item) => {
    const isSecondary = secondaryHrefs.has(item.href);
    const showDivider = isSecondary && !dividerDrawn;
    if (showDivider) dividerDrawn = true;

    const isActive = !item.comingSoon && pathname.startsWith(item.href);

    const content = (
      <>
        {isActive && (
          <span className="bg-primary animate-in fade-in zoom-in-50 absolute top-1/2 left-0 h-4 w-0.5 -translate-y-1/2 rounded-full duration-200" />
        )}
        <item.icon className="size-4 shrink-0" aria-hidden="true" />
        {collapsed ? (
          <span className="sr-only">{t(item.labelKey)}</span>
        ) : (
          <span className="flex flex-1 items-center justify-between gap-2">
            {t(item.labelKey)}
            {item.comingSoon && (
              <span className="border-sidebar-border text-sidebar-foreground/40 rounded-full border px-1.5 py-0.5 text-[9px] font-medium tracking-wide uppercase">
                {t("comingSoon")}
              </span>
            )}
          </span>
        )}
      </>
    );

    const sharedClassName = cn(
      "relative flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium outline-none transition-colors duration-200",
      collapsed && "justify-center px-0",
      // Secondary destinations (News/Smart Alerts/Admin) stay fully
      // functional but read one step quieter than the six primary items —
      // smaller text, more muted at rest — so the sidebar reads "6 primary +
      // a few extras," never "9 equal items."
      isSecondary && !collapsed && "text-[13px]",
    );

    const element = item.comingSoon ? (
      <span
        key={item.href}
        aria-disabled="true"
        className={cn(sharedClassName, "text-sidebar-foreground/35 cursor-default")}
      >
        {content}
      </span>
    ) : (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          sharedClassName,
          isSecondary
            ? "text-sidebar-foreground/45 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring focus-visible:ring-3"
            : "text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring focus-visible:ring-3",
          // Final Design Implementation Pass — champagne/gold is the one
          // accent reserved for selection/CTA/focus (never a semantic
          // action color); the current-page indicator bar above already
          // uses `bg-primary`, this keeps the row background/text in the
          // same family instead of the old neutral sidebar-accent tint.
          isActive && "bg-primary/10 text-primary",
        )}
      >
        {content}
      </Link>
    );

    const rendered = collapsed ? (
      <Tooltip key={item.href}>
        <TooltipTrigger render={element} />
        <TooltipContent side="right">
          {t(item.labelKey)}
          {item.comingSoon ? ` · ${t("comingSoon")}` : ""}
        </TooltipContent>
      </Tooltip>
    ) : (
      element
    );

    if (!showDivider) return [rendered];
    return [
      <div
        key={`divider-${item.href}`}
        role="separator"
        aria-hidden="true"
        className={cn("bg-sidebar-border/60 my-2 h-px", collapsed ? "mx-2" : "mx-1")}
      />,
      rendered,
    ];
  });

  const nav = <nav className={cn("flex flex-col gap-0.5 p-3", className)}>{items}</nav>;

  return collapsed ? <TooltipProvider>{nav}</TooltipProvider> : nav;
}
