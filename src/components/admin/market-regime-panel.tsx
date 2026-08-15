"use client";

import { useTransition } from "react";
import { Waves } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { computeAndStoreCurrentRegimeSnapshot } from "@/features/market-regime/actions";
import type { MarketRegimeSnapshot } from "@/features/market-regime/types";
import type { RetroactiveRegimeReport } from "@/features/market-regime/retroactive";
import { formatRelativeTime } from "@/lib/utils";

/**
 * Market Regime Lab V1 (Pre-Phase-31 completion pass) — two structurally
 * separate things, deliberately never merged into one number: (1) live,
 * admin-triggered point-in-time snapshots (`market_regime_snapshots`,
 * never auto-scheduled — see `actions.ts`'s own doc comment), and (2) a
 * RETROACTIVE_RESEARCH_ONLY report over already-resolved outcome
 * evaluations, computed on demand. Labeled distinctly in the UI so neither
 * is ever mistaken for the other.
 */
export function MarketRegimePanel({
  snapshots,
  retroactive,
  isSuperAdmin,
}: {
  snapshots: MarketRegimeSnapshot[];
  retroactive: RetroactiveRegimeReport;
  isSuperAdmin: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const latest = snapshots[0] ?? null;

  function handleCompute() {
    startTransition(async () => {
      const result = await computeAndStoreCurrentRegimeSnapshot();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`Regime snapshot recorded: ${result.snapshot.trend} / ${result.snapshot.volatility}.`);
    });
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Waves className="text-primary size-4 shrink-0" aria-hidden="true" />
          Market Regime
        </CardTitle>
        <CardDescription>
          Real trend/volatility classification from {retroactive.indexSymbol} closes — never a retroactively
          invented label.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
            Latest live snapshot
          </span>
          {latest ? (
            <div className="flex items-center gap-2">
              <Badge variant="outline">{latest.trend}</Badge>
              <Badge variant="outline">{latest.volatility}</Badge>
              <span className="text-muted-foreground text-xs">{formatRelativeTime(latest.computedAt)}</span>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">No snapshot has been recorded yet.</p>
          )}
          {isSuperAdmin && (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={handleCompute} disabled={isPending}>
              {isPending ? "Computing..." : "Compute current regime now"}
            </Button>
          )}
        </div>

        <div className="border-border/50 flex flex-col gap-2 border-t pt-3">
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
            Retroactive research — resolved outcomes by regime (RETROACTIVE_RESEARCH_ONLY)
          </span>
          {!retroactive.dataAvailable || retroactive.resolvedEvaluationCount === 0 ? (
            <p className="text-muted-foreground text-sm">Not enough resolved evaluations yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {retroactive.byTrend.map((slice) => (
                <span key={slice.key} className="border-border/50 rounded-lg border px-2 py-1 text-xs">
                  <span className="font-medium">{slice.key}</span> — {slice.sampleSize} sample
                  {slice.sampleSize === 1 ? "" : "s"}
                  {slice.hitRatePercent !== null && <span> · {slice.hitRatePercent.toFixed(0)}% hit rate</span>}
                </span>
              ))}
            </div>
          )}
          {retroactive.worstTrendBucket && (
            <p className="text-muted-foreground text-xs">
              Most incorrect calls cluster in <span className="text-foreground">{retroactive.worstTrendBucket}</span>.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
