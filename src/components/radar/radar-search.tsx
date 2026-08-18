"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAssetSearch } from "@/hooks/use-asset-search";
import { mockAssets } from "@/lib/mock-assets-data";
import type { AssetSearchResult } from "@/lib/market-data";

/**
 * Radar Experience V1 (Phase 4) — the centered top-of-page search. Reuses
 * `useAssetSearch()` (the exact debounced live-search hook `AssetCombobox`/
 * the global ⌘K search already use — no new search logic), navigating to
 * `/radar?symbol=<canonical symbol>` on selection so `page.tsx`'s server
 * fetch of `getRadarDetailState()` always resolves against the search
 * result's canonical symbol, never raw typed text. Selecting a result never
 * adds it to candidates by itself — that's an explicit action inside the
 * detail view.
 */
export function RadarSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { results, isLoading } = useAssetSearch(query);

  const localOptions: AssetSearchResult[] = mockAssets.map((asset) => ({
    symbol: asset.symbol,
    name: asset.name,
    currency: asset.currency,
    category: asset.category,
  }));
  const options = query.trim() ? results : localOptions;

  function handleSelect(asset: AssetSearchResult) {
    setOpen(false);
    setQuery("");
    router.push(`/radar?symbol=${encodeURIComponent(asset.symbol)}`);
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="border-input focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 flex h-10 w-full items-center gap-2 rounded-full border bg-transparent px-4 text-sm outline-none focus-visible:ring-3">
          <Search className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <span className="text-muted-foreground">Search any asset...</span>
        </PopoverTrigger>
        <PopoverContent align="center" className="w-(--anchor-width) p-0">
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Search by symbol or name..."
              value={query}
              onValueChange={setQuery}
            />
            <CommandList>
              <CommandEmpty>{isLoading ? "Searching..." : "No asset found."}</CommandEmpty>
              <CommandGroup>
                {options.map((asset) => (
                  <CommandItem
                    key={asset.symbol}
                    value={asset.symbol}
                    onSelect={() => handleSelect(asset)}
                  >
                    <span className="font-medium">{asset.symbol}</span>
                    <span className="text-muted-foreground truncate">— {asset.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
