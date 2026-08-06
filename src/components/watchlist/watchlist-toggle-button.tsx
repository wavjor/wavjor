"use client";

import type { MouseEvent } from "react";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { addWatchlistSymbol, removeWatchlistSymbol } from "@/features/watchlist/actions";

/**
 * Reused in two places: a labeled button on the Asset Detail page header,
 * and a compact icon button in table quick-action columns. The filled star
 * uses `text-primary`, not gold — gold is reserved for AI-touched surfaces
 * elsewhere in this app, not general favorite/bookmark UI.
 */
export function WatchlistToggleButton({
  symbol,
  variant = "button",
}: {
  symbol: string;
  variant?: "button" | "icon";
}) {
  const isWatched = useWatchlistStore((state) => state.symbols.includes(symbol));
  const addSymbol = useWatchlistStore((state) => state.addSymbol);
  const removeSymbol = useWatchlistStore((state) => state.removeSymbol);

  async function handleToggle(event?: MouseEvent) {
    event?.stopPropagation();
    if (isWatched) {
      const result = await removeWatchlistSymbol({ symbol });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      removeSymbol(symbol);
      toast.success(`${symbol} removed from watchlist`);
    } else {
      const result = await addWatchlistSymbol({ symbol });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      addSymbol(symbol);
      toast.success(`${symbol} added to watchlist`);
    }
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={isWatched ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`}
        aria-pressed={isWatched}
        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
      >
        <Star
          className={cn("size-3.5", isWatched && "fill-primary text-primary")}
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant={isWatched ? "secondary" : "outline"}
      onClick={handleToggle}
      aria-pressed={isWatched}
    >
      <Star className={cn("size-4", isWatched && "fill-primary text-primary")} aria-hidden="true" />
      {isWatched ? "In watchlist" : "Add to watchlist"}
    </Button>
  );
}
