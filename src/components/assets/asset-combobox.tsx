"use client";

import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { mockAssets } from "@/lib/mock-assets-data";
import { useAssetSearch } from "@/hooks/use-asset-search";
import type { AssetSearchResult } from "@/lib/market-data";

/**
 * A searchable asset picker (Popover + Command) — swaps in wherever a plain
 * `<Select>` of assets isn't enough to search by symbol or name. Backed by
 * live FMP search (debounced 300ms via `useAssetSearch`, merged server-side
 * with `mockAssets` in `searchSymbols()`), so it can resolve symbols beyond
 * this app's small local catalog. `shouldFilter={false}` on `Command` since
 * filtering now happens server-side, not via cmdk's built-in fuzzy match.
 *
 * `onAssetResolved` fires with the full result (symbol/name/currency)
 * whenever a selection is made, so callers don't need their own
 * `mockAssets.find()` lookup that would fail for a live-search-only symbol.
 * `selectedLabel` lets a caller that tracks the resolved name (from
 * `onAssetResolved`) feed it back in, so the trigger shows the right name
 * even for a symbol outside `mockAssets`.
 */
export function AssetCombobox({
  id,
  value,
  onChange,
  onAssetResolved,
  selectedLabel,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (symbol: string) => void;
  onAssetResolved?: (asset: AssetSearchResult) => void;
  selectedLabel?: string;
  disabled?: boolean;
}) {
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

  const fallbackLabel = localOptions.find((asset) => asset.symbol === value)?.name;
  const triggerLabel = selectedLabel ?? fallbackLabel;

  function handleSelect(asset: AssetSearchResult) {
    onChange(asset.symbol);
    onAssetResolved?.(asset);
    setOpen(false);
    setQuery("");
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        className="border-input focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-lg border bg-transparent px-2.5 py-1 text-sm transition-colors outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className={cn("truncate", !value && "text-muted-foreground")}>
          {value ? `${value}${triggerLabel ? ` — ${triggerLabel}` : ""}` : "Select an asset..."}
        </span>
        <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) p-0">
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
                  <Check
                    className={cn("size-3.5", asset.symbol === value ? "opacity-100" : "opacity-0")}
                    aria-hidden="true"
                  />
                  <span className="font-medium">{asset.symbol}</span>
                  <span className="text-muted-foreground truncate">— {asset.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
