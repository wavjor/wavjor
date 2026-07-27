import { Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { MarketDataHealth } from "@/lib/market-data";

/**
 * Real config/TTL state, not a synthetic uptime ping — `market-data.ts` has
 * no persistent connection to FMP to probe (every call is a one-off HTTP
 * request, already covered by per-function try/catch + simulated-quote
 * fallback throughout that file). "Connected" only means the API key is
 * present, not that it's currently valid/within quota.
 */
export function SystemHealthCard({ health }: { health: MarketDataHealth }) {
  const { fmpKeyConfigured, cacheTtlSeconds } = health;

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Activity className="text-primary size-4 shrink-0" aria-hidden="true" />
            System health
          </CardTitle>
          <Badge variant={fmpKeyConfigured ? "profit" : "loss"}>
            {fmpKeyConfigured ? "FMP connected" : "FMP not configured"}
          </Badge>
        </div>
        <CardDescription>Market Data Service cache TTLs (in-memory, per server process).</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Quote cache</dt>
          <dd className="text-right tabular-nums">{cacheTtlSeconds.quote}s</dd>
          <dt className="text-muted-foreground">Search cache</dt>
          <dd className="text-right tabular-nums">{cacheTtlSeconds.search}s</dd>
          <dt className="text-muted-foreground">Popular list cache</dt>
          <dd className="text-right tabular-nums">{cacheTtlSeconds.popular}s</dd>
          <dt className="text-muted-foreground">Asset detail cache</dt>
          <dd className="text-right tabular-nums">{cacheTtlSeconds.assetDetail}s</dd>
        </dl>
      </CardContent>
    </Card>
  );
}
