"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { navItems, MOBILE_PRIMARY_HREFS } from "@/components/layout/nav-items";
import { useUIStore } from "@/stores/ui-store";

/**
 * Final Design Implementation Pass — mobile primary navigation. Desktop
 * keeps the full sidebar (`AppSidebar`); below `md`, the sidebar is hidden
 * entirely and this fixed bottom bar takes over, showing only the 4
 * highest-priority destinations plus "More" (opens the same nav sheet
 * `MobileNav`'s hamburger used to trigger — that trigger is removed from
 * the topbar now that this is the one mobile nav entry point, avoiding two
 * different controls that both open "the rest of the nav").
 */
export function BottomNav() {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const setMobileNavOpen = useUIStore((state) => state.setMobileNavOpen);
  const primaryItems = navItems.filter((item) => MOBILE_PRIMARY_HREFS.includes(item.href));

  return (
    <nav
      aria-label="Primary"
      className="border-border bg-background/95 fixed inset-x-0 bottom-0 z-20 flex h-16 items-center justify-around border-t backdrop-blur-md md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {primaryItems.map((item) => {
        const isActive = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex min-w-[3.5rem] flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors",
              isActive ? "text-primary" : "text-muted-foreground",
            )}
          >
            <item.icon className="size-5 shrink-0" aria-hidden="true" />
            {t(item.labelKey)}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={() => setMobileNavOpen(true)}
        className="text-muted-foreground flex min-w-[3.5rem] flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium"
      >
        <MoreHorizontal className="size-5 shrink-0" aria-hidden="true" />
        {t("more")}
      </button>
    </nav>
  );
}
