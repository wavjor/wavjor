"use client";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { NavList } from "@/components/layout/nav-list";
import { MOBILE_PRIMARY_HREFS } from "@/components/layout/nav-items";
import { WavjorLogo } from "@/components/brand";
import { useUIStore } from "@/stores/ui-store";

/**
 * Final Design Implementation Pass — the "More" sheet, opened by
 * `BottomNav`'s More button (no trigger of its own anymore; the bottom bar
 * is the one mobile nav entry point). Only shows the destinations the
 * bottom nav doesn't already cover, so nothing appears twice.
 */
export function MobileNav({ isAdmin = false }: { isAdmin?: boolean }) {
  const isOpen = useUIStore((state) => state.isMobileNavOpen);
  const setOpen = useUIStore((state) => state.setMobileNavOpen);

  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetContent side="left" className="bg-sidebar text-sidebar-foreground w-64">
        <SheetHeader>
          <SheetTitle className="text-sidebar-foreground">
            <WavjorLogo size="sm" />
          </SheetTitle>
        </SheetHeader>
        <NavList onNavigate={() => setOpen(false)} isAdmin={isAdmin} excludeHrefs={MOBILE_PRIMARY_HREFS} />
      </SheetContent>
    </Sheet>
  );
}
