"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleMinus, Layers, PlusCircle, SquarePen, XCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import { AddPositionButton } from "@/components/portfolio/add-position-button";
import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import { TONE_BY_ACTION } from "@/features/human-action-engine/presentation";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { buildHoldingsRows } from "@/features/portfolio-intelligence/v2-composer";
import type { HoldingsPreviewRow } from "@/features/portfolio-intelligence/v2-types";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";

const HEALTH_TONE_CLASS: Record<HoldingsPreviewRow["healthTone"], string> = {
  positive: "text-gain",
  neutral: "text-muted-foreground",
  caution: "text-action-wait",
  negative: "text-loss",
};

function formatShares(shares: number) {
  return shares % 1 === 0 ? shares.toString() : shares.toFixed(4);
}

/**
 * WAVJOR — Portfolio Page Redesign, Part 3 "Holdings" — moved higher on the
 * page (right after What Needs Attention), and now leads with ASSET /
 * POSITION VALUE / ALLOCATION % / P&L / WAVJOR ACTION / THESIS-HEALTH — the
 * columns a decision actually needs. Shares/avg buy price/current price
 * stay available but demoted to secondary (hidden below `md`, muted
 * styling) rather than dominating, per the redesign's own "not a dense
 * trading terminal" instruction.
 *
 * `action`/`healthLabel` come from `buildHoldingsRows()` — the SAME
 * per-holding derivation `HoldingsPreview` uses on the Dashboard (Action
 * Coherence: never a stronger/independently-invented action here than the
 * Human Action Engine's own `DecisionSnapshot`). `snapshots` is fetched
 * once server-side by `getPortfolioPageData()` and passed down; this
 * component makes no decision-data fetch of its own.
 *
 * Row click and the "Details" quick action both lead to `/assets/[symbol]`
 * — every holding symbol also exists in mock-assets-data.ts, so the link is
 * never a dead end. Rows show live-priced holdings (`useLivePortfolio`) so
 * this table's numbers always match Portfolio Summary's.
 *
 * Portfolio Redesign V1 (Phase 2) — quick actions are the 5 real ledger
 * operations (Add to position / Reduce / Close / Correct / Detail),
 * replacing the old Edit/Sell/Remove trio. "Remove" (hard delete, no
 * ledger effect) still exists (`removePosition`/`RemovePositionDialog`)
 * but is no longer in this primary row — it was a data-entry-mistake
 * utility, not one of this phase's five spec'd actions.
 */
export function HoldingsTable({ snapshots }: { snapshots: DecisionSnapshot[] }) {
  const router = useRouter();
  const { holdings, metrics, exchangeRates } = useLivePortfolio();
  const openAddToPositionModal = usePortfolioStore((state) => state.openAddToPositionModal);
  const openReduceModal = usePortfolioStore((state) => state.openReduceModal);
  const openCloseModal = usePortfolioStore((state) => state.openCloseModal);
  const openEditModal = usePortfolioStore((state) => state.openEditModal);

  const rows = buildHoldingsRows({ holdings, metrics, exchangeRates, snapshots });
  const rowBySymbol = new Map(rows.map((row) => [row.symbol, row]));

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Your positions</CardTitle>
          <CardDescription>Your tracked positions.</CardDescription>
        </div>
        <AddPositionButton />
      </CardHeader>
      <CardContent className="px-0">
        {holdings.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="You haven't added a position to your portfolio yet."
            description="Use “+ Add position” above to add your first holding."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="border-border/30 hover:bg-transparent">
                <TableHead>Asset</TableHead>
                <TableHead className="text-right">Position value</TableHead>
                <TableHead className="text-right">Allocation</TableHead>
                <TableHead className="text-right">P&amp;L</TableHead>
                <TableHead>Wavjor action</TableHead>
                <TableHead>Thesis / health</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Shares</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Avg buy price</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Current price</TableHead>
                <TableHead className="text-right">Quick action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {holdings.map((holding) => {
                const row = rowBySymbol.get(holding.symbol);
                const isPositivePnl = (row?.pnlValue ?? holding.totalReturn) >= 0;
                return (
                  <TableRow
                    key={holding.symbol}
                    onClick={() => router.push(`/assets/${holding.symbol}`)}
                    className={cn(
                      "border-border/30 hover:bg-muted/30 cursor-pointer",
                      row?.isConcentrated && "bg-gold/[0.03]",
                    )}
                  >
                    <TableCell className="max-w-28 sm:max-w-none">
                      <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                        {holding.symbol}
                        {row?.isConcentrated && (
                          <span className="text-gold/90 text-[9px] font-semibold tracking-[0.08em] uppercase">
                            Concentrated
                          </span>
                        )}
                      </p>
                      <p className="text-muted-foreground truncate text-xs">{holding.name}</p>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatCurrency(row?.value ?? holding.totalValue)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right tabular-nums">
                      {(row?.weightPercent ?? 0).toFixed(1)}%
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-medium tabular-nums",
                        isPositivePnl ? "text-gain" : "text-loss",
                      )}
                    >
                      {formatCurrency(row?.pnlValue ?? holding.totalReturn)} (
                      {formatPercent(row?.pnlPercent ?? holding.totalReturnPercent)})
                    </TableCell>
                    <TableCell>
                      {row?.action ? (
                        <span
                          className={cn(
                            "text-sm font-semibold",
                            HUMAN_ACTION_TONE_TEXT_CLASS[TONE_BY_ACTION[row.action]],
                          )}
                        >
                          {HUMAN_ACTION_LABEL[row.action]}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-xs">Not yet evaluated</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          "text-xs",
                          row ? HEALTH_TONE_CLASS[row.healthTone] : "text-muted-foreground",
                        )}
                      >
                        {row?.healthLabel ?? "Not yet evaluated"}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-right tabular-nums lg:table-cell">
                      {formatShares(holding.shares)}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-right tabular-nums lg:table-cell">
                      {formatCurrency(holding.avgPrice, { currency: holding.currency })}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-right tabular-nums lg:table-cell">
                      {formatCurrency(holding.currentPrice, { currency: holding.currency })}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openAddToPositionModal(holding.symbol);
                          }}
                          aria-label={`Add to ${holding.symbol}`}
                          title="Add to position"
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <PlusCircle className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openReduceModal(holding.symbol);
                          }}
                          aria-label={`Reduce ${holding.symbol}`}
                          title="Reduce position"
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <CircleMinus className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openCloseModal(holding.symbol);
                          }}
                          aria-label={`Close ${holding.symbol}`}
                          title="Close position"
                          className={cn(
                            buttonVariants({ variant: "ghost", size: "icon-sm" }),
                            "hover:bg-loss/10 hover:text-loss",
                          )}
                        >
                          <XCircle className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openEditModal(holding.symbol);
                          }}
                          aria-label={`Correct ${holding.symbol}`}
                          title="Correct position"
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <SquarePen className="size-3.5" aria-hidden="true" />
                        </button>
                        <Link
                          href={`/assets/${holding.symbol}`}
                          aria-label={`View ${holding.symbol} details`}
                          title="Details"
                          onClick={(event) => event.stopPropagation()}
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
