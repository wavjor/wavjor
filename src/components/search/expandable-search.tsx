"use client";

import { useEffect, useId, useRef, useState } from "react";
import { History, Search, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type ExpandableSearchProps = {
  placeholder?: string;
  recentSearches?: string[];
  trending?: string[];
  footerHint?: string;
  className?: string;
  /** Leading icon — defaults to a search glyph, override for non-search framings (e.g. an AI command bar). */
  icon?: LucideIcon;
};

const DEFAULT_RECENT_SEARCHES = ["Apple", "Bitcoin", "Tesla"];
const DEFAULT_TRENDING = ["BTC", "AAPL", "NVDA", "ETH", "GOLD", "TSLA"];

/**
 * A search field that reveals an inline suggestions panel on focus/click,
 * and closes on Escape, outside click, or blur. Meant to become the shared
 * search entry point for Markets, AI Analysis, and Asset Explorer later —
 * `recentSearches`/`trending`/`footerHint` are already props rather than
 * hardcoded so those future call sites can supply real data. Presentational
 * only for now: no query state, no filtering, no result wiring.
 */
export function ExpandableSearch({
  placeholder = "Search stocks, crypto, ETFs...",
  recentSearches = DEFAULT_RECENT_SEARCHES,
  trending = DEFAULT_TRENDING,
  footerHint = "Press Enter to analyze",
  className,
  icon: Icon = Search,
}: ExpandableSearchProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleBlur(event: React.FocusEvent<HTMLInputElement>) {
    if (!containerRef.current?.contains(event.relatedTarget as Node)) {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <div
        className={cn(
          "border-border/60 bg-input/10 backdrop-blur-sm hover:border-primary/40 hover:bg-input/20 focus-within:border-primary/40 focus-within:shadow-glow focus-within:ring-3 focus-within:ring-ring/50 flex w-full items-center gap-3 rounded-2xl border px-4 py-3 transition-all duration-300",
          open && "border-primary/40 bg-input/20",
        )}
      >
        <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <input
          type="text"
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={handleBlur}
          aria-controls={panelId}
          className="text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        <span className="text-muted-foreground hidden shrink-0 items-center gap-1 text-xs font-medium sm:flex">
          <kbd className="bg-muted rounded-md border px-1.5 py-1">Ctrl</kbd>
          <span aria-hidden="true">+</span>
          <kbd className="bg-muted rounded-md border px-1.5 py-1">K</kbd>
        </span>
      </div>

      {open && (
        <Card
          id={panelId}
          role="region"
          aria-label="Search suggestions"
          className="bg-popover/90 animate-in fade-in-0 zoom-in-95 slide-in-from-top-1 absolute inset-x-0 top-full z-20 mt-1.5 gap-3 p-4 text-left shadow-lg backdrop-blur-xl duration-200"
        >
          <div className="flex flex-col gap-2">
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Recent Searches
            </span>
            <ul className="flex flex-col gap-1">
              {recentSearches.map((label) => (
                <li
                  key={label}
                  className="text-foreground/90 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                >
                  <History className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Trending
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {trending.map((symbol) => (
                <Badge key={symbol} variant="outline">
                  {symbol}
                </Badge>
              ))}
            </div>
          </div>

          <div className="text-muted-foreground border-t pt-3 text-xs">{footerHint}</div>
        </Card>
      )}
    </div>
  );
}
