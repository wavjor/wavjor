"use client";

import { useTranslations } from "next-intl";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NavList } from "@/components/layout/nav-list";
import { WavjorLogo } from "@/components/brand";
import { useUIStore } from "@/stores/ui-store";

export function AppSidebar({ isAdmin = false }: { isAdmin?: boolean }) {
  const t = useTranslations("nav");
  const isCollapsed = useUIStore((state) => state.isSidebarCollapsed);
  const toggleCollapsed = useUIStore((state) => state.toggleSidebarCollapsed);

  return (
    <aside
      className={cn(
        "border-sidebar-border bg-sidebar hidden shrink-0 flex-col border-r transition-[width] duration-200 md:flex",
        isCollapsed ? "w-16" : "w-60",
      )}
    >
      <div
        className={cn(
          "border-sidebar-border flex h-16 items-center gap-2 border-b",
          isCollapsed ? "justify-center px-2" : "px-5",
        )}
      >
        <WavjorLogo href="/dashboard" size="lg" showWordmark={!isCollapsed} animateIn />
      </div>
      <div className="flex flex-1 flex-col justify-between overflow-y-auto">
        <NavList collapsed={isCollapsed} isAdmin={isAdmin} />
        <div className={cn("p-3", isCollapsed && "flex justify-center px-2")}>
          <Button
            variant="ghost"
            size={isCollapsed ? "icon" : "sm"}
            onClick={toggleCollapsed}
            aria-label={isCollapsed ? t("expandSidebar") : t("collapseSidebar")}
            className={cn(
              "text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              !isCollapsed && "w-full justify-start gap-2.5",
            )}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="size-4" aria-hidden="true" />
                {t("collapse")}
              </>
            )}
          </Button>
        </div>
      </div>
    </aside>
  );
}
