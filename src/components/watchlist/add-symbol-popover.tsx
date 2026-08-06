"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { useWatchlistStore } from "@/stores/watchlist-store";
import { addWatchlistSymbol } from "@/features/watchlist/actions";

/**
 * Live-search-to-add (via `useAssetSearch`, same debounced FMP search as
 * `AssetCombobox`/`GlobalSearch`) — so symbols outside `mockAssets` (e.g.
 * "SOL") can be tracked too, not just this app's small local catalog.
 * Picking a result adds it instantly (no form, no submit step).
 */
export function AddSymbolPopover() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const symbols = useWatchlistStore((state) => state.symbols);
  const addSymbol = useWatchlistStore((state) => state.addSymbol);
  const { results, isLoading } = useAssetSearch(query);

  const available = results.filter((asset) => !symbols.includes(asset.symbol));

  async function handleSelect(symbol: string) {
    setOpen(false);
    setQuery("");
    const result = await addWatchlistSymbol({ symbol });
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    addSymbol(symbol);
    toast.success(`${symbol} added to watchlist`);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button>
            <Plus className="size-4" aria-hidden="true" />
            Add symbol
          </Button>
        }
      />
      <PopoverContent align="end" className="w-72 p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search by symbol or name..."
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>
              {!query.trim()
                ? "Start typing to search."
                : isLoading
                  ? "Searching..."
                  : "No asset found."}
            </CommandEmpty>
            <CommandGroup>
              {available.map((asset) => (
                <CommandItem
                  key={asset.symbol}
                  value={asset.symbol}
                  onSelect={() => handleSelect(asset.symbol)}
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
  );
}
