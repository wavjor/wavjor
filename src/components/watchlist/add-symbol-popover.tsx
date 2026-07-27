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
import { mockAssets } from "@/lib/mock-assets-data";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { addWatchlistSymbol } from "@/features/watchlist/actions";

/** Search-to-add — lists every mock asset not already tracked; picking one adds it instantly (no form, no submit step). */
export function AddSymbolPopover() {
  const [open, setOpen] = useState(false);
  const symbols = useWatchlistStore((state) => state.symbols);
  const addSymbol = useWatchlistStore((state) => state.addSymbol);

  const available = mockAssets.filter((asset) => !symbols.includes(asset.symbol));

  async function handleSelect(symbol: string) {
    setOpen(false);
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
        <Command>
          <CommandInput placeholder="Search by symbol or name..." />
          <CommandList>
            <CommandEmpty>
              {available.length === 0 ? "Every available asset is already tracked." : "No asset found."}
            </CommandEmpty>
            <CommandGroup>
              {available.map((asset) => (
                <CommandItem
                  key={asset.symbol}
                  value={`${asset.symbol} ${asset.name}`}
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
