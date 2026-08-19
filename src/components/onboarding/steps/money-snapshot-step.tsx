"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { formatCurrency } from "@/lib/utils";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { computeDeployableCash } from "@/features/portfolio/position-math";
import { setupPortfolio, updateMoneySettings } from "@/features/portfolio/actions";

const DEFAULT_PORTFOLIO_NAME = "Main Portfolio";

/**
 * Onboarding Finalization V1 — Step 2 of 5 ("Let's get to know your money").
 * Uses the exact same architecture as Portfolio's Money Settings and
 * Settings > Money (`portfolios.cash_balance` / `user_settings.
 * portfolio_reserved_cash` via `updateMoneySettings` — the same action, the
 * same `computeDeployableCash` derivation), just presented inline rather
 * than behind a dialog.
 *
 * A brand-new user has no `portfolios` row yet (this step now runs BEFORE
 * the old Portfolio step used to create one) — `setupPortfolio` (already
 * used by the old flow, unmodified) is called first if no portfolio exists,
 * silently creating one with a default name. Positions added in Step 3
 * target this same portfolio.
 *
 * Dev-preview has no real portfolio row to write to (`activePortfolioId`
 * never resolves to a real UUID there) — this step detects that and skips
 * the network round trip entirely rather than surfacing a validation error,
 * matching how this app's dev-preview mode is defined everywhere else
 * (render-only, no real Supabase project required).
 */
function isRealPortfolioId(id: string | null): id is string {
  return typeof id === "string" && id.length > 0 && id !== "preview";
}

export function MoneySnapshotStep({
  onBack,
  onSaved,
}: {
  onBack: () => void;
  onSaved: () => void;
}) {
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const setActivePortfolio = usePortfolioStore((state) => state.setActivePortfolio);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const reservedCash = usePortfolioStore((state) => state.reservedCash);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);
  const setReservedCash = usePortfolioStore((state) => state.setReservedCash);

  const [cashInput, setCashInput] = useState(cashBalance ? String(cashBalance) : "");
  const [reservedInput, setReservedInput] = useState(reservedCash ? String(reservedCash) : "");
  const [isPending, startTransition] = useTransition();

  const cashNumber = Number(cashInput);
  const reservedNumber = Number(reservedInput);
  const isValid = cashInput !== "" && cashNumber >= 0 && (reservedInput === "" || reservedNumber >= 0);
  const previewDeployable = isValid
    ? computeDeployableCash(cashNumber, reservedInput === "" ? 0 : reservedNumber)
    : null;

  function handleContinue() {
    if (isPending || !isValid) return;

    startTransition(async () => {
      const reserved = reservedInput === "" ? 0 : reservedNumber;

      let portfolioId = activePortfolioId;
      if (!isRealPortfolioId(portfolioId)) {
        const setupResult = await setupPortfolio({ name: DEFAULT_PORTFOLIO_NAME });
        if ("error" in setupResult) {
          toast.error(setupResult.error);
          return;
        }
        portfolioId = setupResult.portfolioId;
        if (isRealPortfolioId(portfolioId)) {
          setActivePortfolio(portfolioId);
        }
      }

      if (!isRealPortfolioId(portfolioId)) {
        // Dev-preview: nothing real to persist — reflect the entered values
        // locally so the rest of the wizard/app previews consistently.
        setCashBalance(cashNumber);
        setReservedCash(reserved);
        onSaved();
        return;
      }

      const result = await updateMoneySettings({
        portfolioId,
        cashBalance: cashNumber,
        reservedCash: reserved,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      setCashBalance(result.cashBalance);
      setReservedCash(result.reservedCash);
      onSaved();
    });
  }

  return (
    <OnboardingStepShell
      title="Let's get to know your money"
      description="Wavjor will size new Buy/Add plans against this amount."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <Button
            type="button"
            onClick={handleContinue}
            disabled={isPending || !isValid}
            className="ml-auto"
          >
            {isPending ? "Saving..." : "Continue"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="onboarding-cash">Cash</Label>
        <Input
          id="onboarding-cash"
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          placeholder="0.00"
          value={cashInput}
          onChange={(event) => setCashInput(event.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="onboarding-reserved">Reserved cash</Label>
        <Input
          id="onboarding-reserved"
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          placeholder="0.00"
          value={reservedInput}
          onChange={(event) => setReservedInput(event.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Deployable cash</Label>
        <p className="text-foreground font-heading text-lg font-semibold tabular-nums">
          {previewDeployable !== null ? formatCurrency(previewDeployable) : "—"}
        </p>
        <p className="text-muted-foreground text-xs">Derived automatically — cash minus reserved cash.</p>
      </div>
    </OnboardingStepShell>
  );
}
