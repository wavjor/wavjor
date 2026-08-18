"use client";

import { usePortfolioStore } from "@/stores/portfolio-store";
import { Badge } from "@/components/ui/badge";

/** Assets V1 (Phase 6A) — "In your portfolio" indicator, reusing the store's real, server-hydrated holdings (Phase 1/2) — no new lookup. */
export function AssetPortfolioIndicator({ symbol }: { symbol: string }) {
  const isOwned = usePortfolioStore((state) =>
    state.holdings.some((holding) => holding.symbol === symbol),
  );

  if (!isOwned) return null;

  return <Badge variant="profit">In your portfolio</Badge>;
}
