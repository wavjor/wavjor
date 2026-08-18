"use client";

import { type FormEvent, type ReactElement, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/utils";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { computeDeployableCash } from "@/features/portfolio/position-math";
import { updateMoneySettings } from "@/features/portfolio/actions";

/**
 * Portfolio Redesign V1 (Phase 2) — the ONE shared Cash / Reserved cash /
 * Deployable cash (readonly, derived) editor. Mounted from the Portfolio
 * page now; Settings' "Para Ayarları" section (Phase 7A) imports this exact
 * same component rather than building a second, divergent cash-editing UI,
 * per this phase's own instruction. Edits `portfolios.cash_balance` /
 * `user_settings.portfolio_reserved_cash` directly via `updateMoneySettings`
 * — a deliberate, explicit user correction, distinct from the five
 * trade-driven ledger operations (see that action's own doc comment).
 *
 * `trigger` lets a caller override the default text-button opener (e.g. a
 * different label/placement in Settings) without duplicating the form —
 * same optional-trigger pattern as `CreateAlertModal`.
 */
export function MoneySettingsDialog({ trigger }: { trigger?: ReactElement }) {
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const reservedCash = usePortfolioStore((state) => state.reservedCash);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);
  const setReservedCash = usePortfolioStore((state) => state.setReservedCash);

  const [isOpen, setIsOpen] = useState(false);
  const [cashInput, setCashInput] = useState("");
  const [reservedInput, setReservedInput] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleOpenChange(open: boolean) {
    if (open) {
      setCashInput(String(cashBalance));
      setReservedInput(String(reservedCash));
    }
    setIsOpen(open);
  }

  const cashNumber = Number(cashInput);
  const reservedNumber = Number(reservedInput);
  const isValid =
    cashInput !== "" && cashNumber >= 0 && reservedInput !== "" && reservedNumber >= 0;
  const previewDeployable = isValid ? computeDeployableCash(cashNumber, reservedNumber) : null;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!activePortfolioId || !isValid) return;

    startTransition(async () => {
      const result = await updateMoneySettings({
        portfolioId: activePortfolioId,
        cashBalance: cashNumber,
        reservedCash: reservedNumber,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      setCashBalance(result.cashBalance);
      setReservedCash(result.reservedCash);
      toast.success("Money settings updated");
      setIsOpen(false);
    });
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          trigger ?? (
            <button type="button" className="text-gold text-sm font-semibold hover:underline">
              Edit money settings
            </button>
          )
        }
      />
      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Money settings</DialogTitle>
            <DialogDescription>
              Your real cash balance and how much of it you want kept in reserve, out of new
              positions.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="money-settings-cash">Cash</Label>
            <Input
              id="money-settings-cash"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={cashInput}
              onChange={(event) => setCashInput(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="money-settings-reserved">Reserved cash</Label>
            <Input
              id="money-settings-reserved"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={reservedInput}
              onChange={(event) => setReservedInput(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Deployable cash</Label>
            <p className="text-foreground font-heading text-lg font-semibold tabular-nums">
              {previewDeployable !== null ? formatCurrency(previewDeployable) : "—"}
            </p>
            <p className="text-muted-foreground text-xs">
              Derived automatically — cash minus reserved cash.
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isValid || isPending}>
              {isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
