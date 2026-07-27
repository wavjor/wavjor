"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePortfolioStore } from "@/stores/portfolio-store";

export function AddToPortfolioButton({ symbol }: { symbol: string }) {
  const openAddModalForAsset = usePortfolioStore((state) => state.openAddModalForAsset);

  return (
    <Button onClick={() => openAddModalForAsset(symbol)}>
      <Plus className="size-4" aria-hidden="true" />
      Add to portfolio
    </Button>
  );
}
