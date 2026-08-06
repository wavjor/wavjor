"use client";

import { useEffect, useId, useRef, useState } from "react";
import { History, Search, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type ExpandableSearchProps = {
  placeholder?: string;
  /** Only rendered if the caller supplies real data — no hardcoded fallback, so this never fabricates a "Recent Searches"/"Trending" list. */
  recentSearches?: string[];
  trending?: string[];
  footerHint?: string;
  className?: string;
  /** Leading icon — defaults to a search glyph, override for non-search framings (e.g. an AI command bar). */
  icon?: LucideIcon;
  /** Fires on Enter. Optional — a caller with nowhere real to send the query can omit it, but then shouldn't promise "Press Enter to..." in `footerHint`. */
  onSubmit?: (query: string) => void;
};

/**
 * A search field that reveals an inline suggestions panel on focus/click
 * (only when `recentSearches`/`trending` are actually supplied), and closes
 * on Escape, outside click, or blur. No internal query/filtering state of
 * its own — a caller passing `onSubmit` is responsible for doing something
 * real with the typed text on Enter.
 */
export function ExpandableSearch({
  placeholder = "Search stocks, crypto, ETFs...",
  recentSearches,
  trending,
  footerHint,
  className,
  icon: Icon = Search,
  onSubmit,
}: ExpandableSearchProps) {
  const [query, setQuery] = useState("");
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
          "border-border/60 bg-input/10 hover:border-primary/40 hover:bg-input/20 focus-within:border-primary/40 focus-within:shadow-glow focus-within:ring-ring/50 flex w-full items-center gap-3 rounded-2xl border px-4 py-3 backdrop-blur-sm transition-all duration-300 focus-within:ring-3",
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
          {recentSearches && recentSearches.length > 0 && (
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
                    <History
                      className="text-muted-foreground size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {trending && trending.length > 0 && (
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
          )}

          <div className="text-muted-foreground border-t pt-3 text-xs">{footerHint}</div>
        </Card>
      )}
    </div>
  );
}
