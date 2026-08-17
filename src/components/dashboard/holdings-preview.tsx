"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import { TONE_BY_ACTION } from "@/features/human-action-engine/presentation";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { buildHoldingsPreview } from "@/features/portfolio-intelligence/v2-composer";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";
import type { HoldingsPreviewRow } from "@/features/portfolio-intelligence/v2-types";

const HEALTH_TONE_CLASS: Record<HoldingsPreviewRow["healthTone"], string> = {
  positive: "text-gain",
  neutral: "text-muted-foreground",
  caution: "text-action-wait",
  negative: "text-loss",
};

/**
 * WAVJOR — Dashboard Portfolio Summary + Portfolio Intelligence V2, Part 2.
 *
 * A compact preview inside the same portfolio context as `PortfolioSummary`
 * — "where is it?" alongside Summary's "what do I have?" — never the full
 * detailed holdings surface (`HoldingsTable` on `/portfolio` keeps that
 * role unchanged). Prioritizes positions needing attention (an owned
 * reduce/sell action, or a thesis in caution/negative health) over largest-
 * by-value, falling back to largest only when nothing currently needs
 * attention (`buildHoldingsPreview`, `v2-composer.ts`).
 *
 * `action`/health are read straight from this user's own `DecisionSnapshot`
 * rows (already fetched once by `page.tsx` for "Today") — never a second,
 * independently-invented judgment, and never a stronger action than the
 * Human Action Engine itself decided (Action Coherence).
 */
export function HoldingsPreview({ snapshots, className }: { snapshots: DecisionSnapshot[]; className?: string }) {
  const t = useTranslations("dashboard");
  const tAction = useTranslations("humanAction");
  const { holdings, metrics, exchangeRates } = useLivePortfolio();

  if (holdings.length === 0) return null;

  const selection = buildHoldingsPreview({ holdings, metrics, exchangeRates, snapshots });

  return (
    <section className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
          {selection.mode === "ATTENTION" ? t("holdingsNeedingAttention") : t("largestHoldings")}
        </p>
      </div>

      <div className="border-border/40 flex flex-col divide-y divide-[var(--border)]/40 border-t">
        {selection.rows.map((row) => {
          const isPositivePnl = row.pnlValue >= 0;
          return (
            <Link
              key={row.symbol}
              href={`/assets/${row.symbol}`}
              className="flex items-center gap-3 py-2.5 text-left"
            >
              <div className="min-w-0 flex-1">
                <span className="text-foreground text-sm font-semibold">{row.symbol}</span>
                <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  {row.action ? (
                    <span className={cn("text-xs font-semibold", HUMAN_ACTION_TONE_TEXT_CLASS[TONE_BY_ACTION[row.action]])}>
                      {tAction(row.action)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-xs">{t("notYetEvaluated")}</span>
                  )}
                  {row.isConcentrated && (
                    <span className="text-gold/90 text-[10px] font-semibold tracking-[0.08em] uppercase">
                      {t("concentrated")}
                    </span>
                  )}
                </p>
                <p className={cn("truncate text-xs", HEALTH_TONE_CLASS[row.healthTone])}>{row.healthLabel}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <span className="text-foreground text-sm font-semibold tabular-nums">{formatCurrency(row.value)}</span>
                <span className="text-muted-foreground text-xs tabular-nums">{row.weightPercent.toFixed(1)}%</span>
              </div>
              <div className="flex w-24 shrink-0 flex-col items-end gap-0.5">
                <span className={cn("text-sm font-semibold tabular-nums", isPositivePnl ? "text-gain" : "text-loss")}>
                  {isPositivePnl ? "+" : ""}
                  {formatCurrency(row.pnlValue)}
                </span>
                <span className={cn("text-xs tabular-nums", isPositivePnl ? "text-gain" : "text-loss")}>
                  {formatPercent(row.pnlPercent)}
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {selection.moreCount > 0 && (
        <div className="flex justify-end text-xs">
          <Link
            href="/portfolio"
            className="text-intelligence inline-flex shrink-0 items-center gap-1 font-semibold"
          >
            {t("moreHoldingsOnPortfolio", { count: selection.moreCount })}
            <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  );
}
