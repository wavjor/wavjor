"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { WavjorLogo } from "@/components/brand";

type NavLink = { label: string; href: string; badge?: boolean };

/**
 * The header nav (`Features`/`AI Engine`/`Pricing`) was `hidden md:flex` with
 * no mobile equivalent — those anchors were simply unreachable below the
 * `md` breakpoint. Same `Sheet` primitive the authenticated app shell's
 * `MobileNav` uses, scoped to this layout's own local state since the
 * marketing site doesn't share the app's `ui-store`.
 */
export function MarketingMobileNav({ links }: { links: NavLink[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Open navigation menu"
          />
        }
      >
        <Menu className="size-5" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="left" className="w-64">
        <SheetHeader>
          <SheetTitle>
            <WavjorLogo size="sm" />
          </SheetTitle>
        </SheetHeader>
        <nav className="flex flex-col gap-1 px-4 pb-4">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className="text-foreground/80 hover:text-foreground hover:bg-muted inline-flex items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors"
            >
              {link.label}
              {link.badge && (
                <Badge variant="ai" className="ml-1.5 h-4 px-1.5 text-[10px]">
                  PRO
                </Badge>
              )}
            </a>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
