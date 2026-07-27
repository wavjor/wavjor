"use client";

import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { NavList } from "@/components/layout/nav-list";
import { WavjorLogo } from "@/components/brand";
import { useUIStore } from "@/stores/ui-store";

export function MobileNav({ isAdmin = false }: { isAdmin?: boolean }) {
  const isOpen = useUIStore((state) => state.isMobileNavOpen);
  const setOpen = useUIStore((state) => state.setMobileNavOpen);

  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation" />
        }
      >
        <Menu className="size-5" />
      </SheetTrigger>
      <SheetContent side="left" className="bg-sidebar text-sidebar-foreground w-64">
        <SheetHeader>
          <SheetTitle className="text-sidebar-foreground">
            <WavjorLogo size="sm" />
          </SheetTitle>
        </SheetHeader>
        <NavList onNavigate={() => setOpen(false)} isAdmin={isAdmin} />
      </SheetContent>
    </Sheet>
  );
}
