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

/** A searchable asset picker (Popover + Command) — swaps in wherever a plain `<Select>` of assets isn't enough to search by symbol or name. */
export function AssetCombobox({
  id,
  value,
  onChange,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (symbol: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = mockAssets.find((asset) => asset.symbol === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        className="border-input focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-lg border bg-transparent px-2.5 py-1 text-sm transition-colors outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className={cn("truncate", !selected && "text-muted-foreground")}>
          {selected ? `${selected.symbol} — ${selected.name}` : "Select an asset..."}
        </span>
        <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) p-0">
        <Command>
          <CommandInput placeholder="Search by symbol or name..." />
          <CommandList>
            <CommandEmpty>No asset found.</CommandEmpty>
            <CommandGroup>
              {mockAssets.map((asset) => (
                <CommandItem
                  key={asset.symbol}
                  value={`${asset.symbol} ${asset.name}`}
                  onSelect={() => {
                    onChange(asset.symbol);
                    setOpen(false);
                  }}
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
