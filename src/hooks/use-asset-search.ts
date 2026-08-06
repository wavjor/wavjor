"use client";

import { useEffect, useState } from "react";
import type { AssetSearchResult } from "@/lib/market-data";

const DEBOUNCE_MS = 300;

/**
 * Debounced live asset search — shared by `AssetCombobox` (Add Position
 * modal) and `GlobalSearch` (⌘K), so both get the same 300ms debounce and
 * quota-friendly behavior instead of each rolling its own. The actual merge
 * of local `mockAssets` + live FMP results happens server-side in
 * `searchSymbols()`; this hook just owns the debounce/fetch/loading state.
 */
export function useAssetSearch(query: string): {
  results: AssetSearchResult[];
  isLoading: boolean;
} {
  const [results, setResults] = useState<AssetSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    let cancelled = false;

    const timeout = setTimeout(() => {
      fetch(`/api/market-data/search?query=${encodeURIComponent(trimmed)}`)
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (!cancelled) {
            setResults(data?.results ?? []);
            setIsLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) setIsLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query]);

  return { results, isLoading };
}
