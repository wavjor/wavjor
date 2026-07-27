"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { navItems } from "@/components/layout/nav-items";
import { mockMarketOverview } from "@/lib/mock-dashboard-data";
import { useUIStore } from "@/stores/ui-store";

export function GlobalSearch() {
  const open = useUIStore((state) => state.isSearchOpen);
  const setOpen = useUIStore((state) => state.setSearchOpen);
  const router = useRouter();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen(!useUIStore.getState().isSearchOpen);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [setOpen]);

  function navigateTo(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <>
      <Button
        variant="outline"
        aria-label="Search"
        onClick={() => setOpen(true)}
        className="text-muted-foreground w-9 justify-center gap-2 px-0 font-normal sm:w-56 sm:justify-between sm:px-2.5"
      >
        <span className="flex items-center gap-2">
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Search...</span>
        </span>
        <kbd className="bg-muted text-muted-foreground hidden rounded border px-1.5 py-0.5 text-[10px] font-medium sm:inline-block">
          ⌘K
        </kbd>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search Wavjor"
        description="Find markets, watchlists, and settings."
      >
        <CommandInput placeholder="Search assets, or jump to a page..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          <CommandGroup heading="Watchlist">
            {mockMarketOverview.map((instrument) => (
              <CommandItem key={instrument.symbol} value={`${instrument.symbol} ${instrument.name}`}>
                <span className="font-semibold">{instrument.symbol}</span>
                <span className="text-muted-foreground truncate">{instrument.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Navigate">
            {navItems.map((item) => (
              <CommandItem
                key={item.href}
                value={item.label}
                disabled={item.comingSoon}
                onSelect={() => navigateTo(item.href)}
              >
                <item.icon aria-hidden="true" />
                {item.label}
                {item.comingSoon && <CommandShortcut>Soon</CommandShortcut>}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
