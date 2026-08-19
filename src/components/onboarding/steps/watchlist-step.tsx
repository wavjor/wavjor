"use client";

import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { AddSymbolPopover } from "@/components/watchlist/add-symbol-popover";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { removeWatchlistSymbol } from "@/features/watchlist/actions";

/**
 * Reuses the real Watchlist system as-is: `AddSymbolPopover` (live FMP
 * search + `addWatchlistSymbol`) and `useWatchlistStore` are the same
 * components/store the `/watchlist` page uses — nothing here is
 * onboarding-specific mock data, every add/remove hits `watchlist_items`.
 */
export function WatchlistStep({
  onBack,
  onContinue,
}: {
  onBack: () => void;
  onContinue: () => void;
}) {
  const symbols = useWatchlistStore((state) => state.symbols);
  const removeSymbol = useWatchlistStore((state) => state.removeSymbol);

  async function handleRemove(symbol: string) {
    const result = await removeWatchlistSymbol({ symbol });
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    removeSymbol(symbol);
  }

  return (
    <OnboardingStepShell
      title="What do you want to track?"
      description="Choose the assets you want Radar to track closely and regularly for you."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack}>
            Back
          </Button>
          <div className="ml-auto flex gap-2">
            {symbols.length === 0 && (
              <Button type="button" variant="outline" onClick={onContinue}>
                Skip for now
              </Button>
            )}
            <Button type="button" onClick={onContinue}>
              Continue
            </Button>
          </div>
        </>
      }
    >
      <AddSymbolPopover />
      {symbols.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No assets added yet. Search above to start tracking.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {symbols.map((symbol) => (
            <Badge key={symbol} variant="outline" className="h-7 gap-1.5 pr-1 text-sm">
              {symbol}
              <button
                type="button"
                onClick={() => handleRemove(symbol)}
                aria-label={`Remove ${symbol} from watchlist`}
                className="hover:bg-muted rounded-full p-0.5"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </OnboardingStepShell>
  );
}
