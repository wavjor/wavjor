"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePortfolioStore } from "@/stores/portfolio-store";

export function AddPositionButton() {
  const openAddModal = usePortfolioStore((state) => state.openAddModal);

  return (
    <Button onClick={openAddModal}>
      <Plus className="size-4" aria-hidden="true" />
      Add position
    </Button>
  );
}
