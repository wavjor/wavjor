import { Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { MarketDataHealth } from "@/lib/market-data";
import type { AiProviderStatus } from "@/features/ai-analysis/service";

/**
 * Real config/TTL state, not a synthetic uptime ping — `market-data.ts` has
 * no persistent connection to FMP to probe (every call is a one-off HTTP
 * request, already covered by per-function try/catch + simulated-quote
 * fallback throughout that file). "Connected" only means the API key is
 * present, not that it's currently valid/within quota.
 *
 * `aiProviderStatus` is the one place provider/model detail is surfaced at
 * all — the end-user-facing AI cards only ever show sentiment/confidence/
 * disclaimer, never "deterministic" vs. "openai" plumbing.
 */
export function SystemHealthCard({
  health,
  aiProviderStatus,
}: {
  health: MarketDataHealth;
  aiProviderStatus: AiProviderStatus;
}) {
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
        <CardDescription>
          Market Data Service cache TTLs (in-memory, per server process).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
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
        <div className="border-border/50 flex items-center justify-between border-t pt-3 text-sm">
          <span className="text-muted-foreground">AI provider</span>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="capitalize">
              {aiProviderStatus.provider}
            </Badge>
            {aiProviderStatus.model && <Badge variant="outline">{aiProviderStatus.model}</Badge>}
            <Badge variant={aiProviderStatus.configured ? "profit" : "loss"}>
              {aiProviderStatus.configured ? "Ready" : "Not configured"}
            </Badge>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
