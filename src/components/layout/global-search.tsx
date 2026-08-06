"use client";

import { useEffect, useState } from "react";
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
import { useAssetSearch } from "@/hooks/use-asset-search";

/**
 * `shouldFilter={false}` on `CommandDialog`: with a live-search "Assets"
 * group, cmdk's own fuzzy filter would fight the already-server-filtered
 * results, so this dialog filters the Watchlist/Navigate groups itself
 * against the same typed query instead.
 */
export function GlobalSearch() {
  const open = useUIStore((state) => state.isSearchOpen);
  const setOpen = useUIStore((state) => state.setSearchOpen);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const { results: assetResults, isLoading } = useAssetSearch(query);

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
    setQuery("");
    router.push(href);
  }

  const q = query.trim().toLowerCase();
  const watchlistMatches = mockMarketOverview.filter(
    (instrument) =>
      !q ||
      instrument.symbol.toLowerCase().includes(q) ||
      instrument.name.toLowerCase().includes(q),
  );
  const navMatches = navItems.filter((item) => !q || item.label.toLowerCase().includes(q));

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
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
        title="Search Wavjor"
        description="Find markets, watchlists, and settings."
        shouldFilter={false}
      >
        <CommandInput
          placeholder="Search assets, or jump to a page..."
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          <CommandEmpty>{isLoading ? "Searching..." : "No results found."}</CommandEmpty>
          {query.trim() && (
            <CommandGroup heading="Assets">
              {assetResults.map((asset) => (
                <CommandItem
                  key={asset.symbol}
                  value={asset.symbol}
                  onSelect={() => navigateTo(`/assets/${asset.symbol}`)}
                >
                  <span className="font-semibold">{asset.symbol}</span>
                  <span className="text-muted-foreground truncate">{asset.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {watchlistMatches.length > 0 && (
            <CommandGroup heading="Watchlist">
              {watchlistMatches.map((instrument) => (
                <CommandItem
                  key={instrument.symbol}
                  value={instrument.symbol}
                  onSelect={() => navigateTo(`/assets/${instrument.symbol}`)}
                >
                  <span className="font-semibold">{instrument.symbol}</span>
                  <span className="text-muted-foreground truncate">{instrument.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandSeparator />
          <CommandGroup heading="Navigate">
            {navMatches.map((item) => (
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
