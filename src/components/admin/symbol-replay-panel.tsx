import Link from "next/link";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatRelativeTime } from "@/lib/utils";
import type { OutcomeEvaluation } from "@/features/outcome-evaluation/types";

const STATUS_VARIANT: Record<OutcomeEvaluation["status"], "profit" | "outline" | "loss"> = {
  RESOLVED: "profit",
  PENDING: "outline",
  INSUFFICIENT_DATA: "loss",
};

/**
 * Historical Replay Engine V1 (Phase 23) — a plain server-rendered search:
 * `?symbol=` round-trips through the URL (same pattern as every other
 * search-form-as-GET in this app), so the timeline it shows is exactly
 * `getSymbolReplayTimeline()`'s real chronological evaluation history for
 * that symbol, no client-side re-fetch layer.
 */
export function SymbolReplayPanel({
  symbol,
  timeline,
}: {
  symbol: string;
  timeline: OutcomeEvaluation[] | null;
}) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="text-primary size-4 shrink-0" aria-hidden="true" />
          Historical Replay
        </CardTitle>
        <CardDescription>
          Every outcome evaluation ever recorded for a symbol, in the order it happened.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form action="/admin/research" method="GET" className="flex items-end gap-2">
          <Input name="symbol" defaultValue={symbol} placeholder="AAPL" className="w-40 uppercase" />
          <Button type="submit">Replay</Button>
        </form>

        {timeline === null ? (
          <p className="text-muted-foreground text-sm">Enter a symbol to replay its evaluation history.</p>
        ) : timeline.length === 0 ? (
          <p className="text-muted-foreground text-sm">No evaluations recorded for {symbol.toUpperCase()}.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {timeline.map((evaluation) => (
              <div
                key={`${evaluation.radarSituationId}-${evaluation.evaluatedAt}`}
                className="border-border/40 flex items-center justify-between gap-3 border-b pb-2 text-sm last:border-b-0"
              >
                <span className="text-muted-foreground text-xs">{formatRelativeTime(evaluation.anchorAt)}</span>
                <span>
                  expected {evaluation.expectedDirection} over {evaluation.horizon}
                </span>
                <span className="tabular-nums">
                  {evaluation.realizedReturnPercent !== null
                    ? `${evaluation.realizedReturnPercent.toFixed(2)}%`
                    : "—"}
                </span>
                <Badge variant={STATUS_VARIANT[evaluation.status]}>{evaluation.status}</Badge>
                <Link
                  href={`/assets/${evaluation.symbol}`}
                  className="text-intelligence text-xs font-semibold"
                >
                  View asset
                </Link>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
