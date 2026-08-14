"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { AddPositionModal } from "@/components/portfolio/add-position-modal";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { setupPortfolio } from "@/features/portfolio/actions";

const DEFAULT_PORTFOLIO_NAME = "Main Portfolio";

/**
 * Personal Investment Profile V2 Phase 16 — onboarding must "strongly
 * encourage" telling Wavjor what the user already owns. Rather than
 * building a second holdings-entry form (this module has zero market-data
 * access on purpose — Phase 37, no new provider calls), this reuses the
 * exact same globally-mounted `AddPositionModal` the real Portfolio page
 * uses, including its existing "I don't know my average cost" support —
 * nothing here is a duplicate implementation.
 */
export function PortfolioStep({
  defaultPortfolioName,
  onBack,
  onSkip,
  onSaved,
}: {
  defaultPortfolioName: string | null;
  onBack: () => void;
  onSkip: () => void;
  onSaved: (name: string | null) => void;
}) {
  const [name, setName] = useState(defaultPortfolioName ?? DEFAULT_PORTFOLIO_NAME);
  const [createdName, setCreatedName] = useState<string | null>(defaultPortfolioName);
  const [isPending, startTransition] = useTransition();

  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const setActivePortfolio = usePortfolioStore((state) => state.setActivePortfolio);
  const openAddModal = usePortfolioStore((state) => state.openAddModal);
  const holdingsCount = usePortfolioStore((state) => state.holdings.length);

  // A fresh onboarding session starts from an empty store (see
  // portfolio-store.ts's own doc comment) — reset any stale holdings from a
  // previous session/tab so this step's "added N holdings" count is honest.
  useEffect(() => {
    usePortfolioStore.getState().setHoldings([]);
  }, []);

  function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed || isPending) return;
    startTransition(async () => {
      const result = await setupPortfolio({ name: trimmed });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setCreatedName(trimmed);
      if (result.portfolioId) setActivePortfolio(result.portfolioId);
      toast.success("Portfolio created.");
    });
  }

  return (
    <OnboardingStepShell
      title="What do you already own?"
      description="Tell Wavjor what you hold — this is what makes guidance personal instead of generic."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <div className="ml-auto flex gap-2">
            {!createdName && (
              <Button type="button" variant="outline" onClick={onSkip} disabled={isPending}>
                Skip
              </Button>
            )}
            <Button type="button" onClick={() => onSaved(createdName)} disabled={isPending}>
              Continue
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="portfolioName">Portfolio name</Label>
        <Input
          id="portfolioName"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
        />
      </div>
      {createdName ? (
        <div className="text-gain flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>&ldquo;{createdName}&rdquo; is ready.</span>
        </div>
      ) : null}
      <Button
        type="button"
        variant="secondary"
        onClick={handleCreate}
        disabled={isPending || !name.trim()}
        className="w-fit"
      >
        {isPending ? "Saving..." : createdName ? "Update name" : "Create portfolio"}
      </Button>

      {createdName && activePortfolioId && (
        <div className="border-border flex flex-col gap-2 border-t pt-4">
          <p className="text-sm font-medium">
            {holdingsCount > 0
              ? `${holdingsCount} holding${holdingsCount === 1 ? "" : "s"} added`
              : "Add what you currently own"}
          </p>
          <p className="text-muted-foreground text-xs">
            Don&apos;t know your exact average cost? You can mark it unknown when adding a position — that&apos;s
            fine, and it won&apos;t block anything.
          </p>
          <Button type="button" variant="outline" onClick={openAddModal} className="w-fit gap-1.5">
            <Plus className="size-4" aria-hidden="true" />
            Add a holding
          </Button>
        </div>
      )}

      <AddPositionModal />
    </OnboardingStepShell>
  );
}
