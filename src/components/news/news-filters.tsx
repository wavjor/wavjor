"use client";

import { useEffect, useState } from "react";
import { AssetCombobox } from "@/components/assets/asset-combobox";
import { Button } from "@/components/ui/button";
import { NewsList } from "@/components/news/news-list";
import { NewsSkeleton } from "@/components/news/news-skeleton";
import type { NewsItem } from "@/lib/news-data";

/**
 * Client-side symbol filter for `/news` — reuses `AssetCombobox` (already
 * built for Add Position / Watchlist) instead of a new picker. Clearing the
 * symbol restores `initialItems` (the server-rendered latest-news list) with
 * no extra fetch, same "no loading flicker on first paint" idea as
 * `useLivePortfolio`.
 */
export function NewsFilters({ initialItems }: { initialItems: NewsItem[] }) {
  const [symbol, setSymbol] = useState("");
  const [items, setItems] = useState<NewsItem[]>(initialItems);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!symbol) {
      setItems(initialItems);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    fetch(`/api/fmp/news?symbols=${encodeURIComponent(symbol)}&limit=20`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled) setItems(data?.items ?? []);
      })
      .catch(() => {
        // Keep whatever was already showing rather than clearing the list.
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [symbol, initialItems]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full max-w-xs">
          <AssetCombobox value={symbol} onChange={setSymbol} />
        </div>
        {symbol && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setSymbol("")}>
            Clear
          </Button>
        )}
      </div>
      {isLoading ? (
        <NewsSkeleton />
      ) : (
        <NewsList
          items={items}
          showSymbols={!symbol}
          emptyDescription={
            symbol
              ? "No recent headlines for this symbol."
              : "No market headlines available right now."
          }
        />
      )}
    </div>
  );
}
