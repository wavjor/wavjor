"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { computeDeployableCash } from "@/features/portfolio/position-math";
import { MoneySettingsDialog } from "@/components/portfolio/money-settings-dialog";

/**
 * Settings & Onboarding V1 (Phase 7A) — Settings' "Money Settings" section.
 * Deliberately the SAME `MoneySettingsDialog` (Phase 2, `components/portfolio/`)
 * and the SAME store-hydrated `cashBalance`/`reservedCash` Portfolio's own
 * summary reads — never a second cash-editing UI or a second derivation of
 * deployable cash.
 */
export function MoneySettingsSummary() {
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const reservedCash = usePortfolioStore((state) => state.reservedCash);
  const deployableCash = computeDeployableCash(cashBalance, reservedCash);

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Money settings</CardTitle>
        <CardDescription>
          Your real cash balance and how much of it you want kept in reserve — the same figures
          Portfolio uses.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              Cash
            </span>
            <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
              {formatCurrency(cashBalance)}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              Reserved cash
            </span>
            <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
              {formatCurrency(reservedCash)}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              Deployable cash
            </span>
            <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
              {formatCurrency(deployableCash)}
            </span>
          </div>
        </div>
        <MoneySettingsDialog />
      </CardContent>
    </Card>
  );
}
