"use client";

import { useEffect } from "react";
import { useRecentlyViewedStore } from "@/stores/recently-viewed-store";

/** Assets V1 (Phase 6A) — renders nothing, records this Asset Detail visit for the Explorer's "Recently viewed" category. Mounted once per page load; same "invisible tracker" pattern as `AppDataHydrator`. */
export function TrackRecentlyViewed({ symbol }: { symbol: string }) {
  const addSymbol = useRecentlyViewedStore((state) => state.addSymbol);

  useEffect(() => {
    addSymbol(symbol);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  return null;
}
