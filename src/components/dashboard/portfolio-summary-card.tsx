import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sparkline } from "@/components/dashboard/sparkline";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import type { PortfolioSummary } from "@/lib/mock-dashboard-data";

export function PortfolioSummaryCard({ summary }: { summary: PortfolioSummary }) {
  const isPositive = summary.dayChangePercent >= 0;
  const trendClass = isPositive ? "text-gain" : "text-loss";

  return (
    <Card className="col-span-full lg:col-span-2">
      <CardHeader>
        <CardDescription>Portfolio value</CardDescription>
        <CardTitle className="text-4xl font-semibold tracking-tight tabular-nums">
          {formatCurrency(summary.totalValue)}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-center gap-2 text-sm">
          <span className={cn("font-medium tabular-nums", trendClass)}>
            {isPositive ? "+" : ""}
            {formatCurrency(summary.dayChangeValue)} ({formatPercent(summary.dayChangePercent)})
          </span>
          <span className="text-muted-foreground">today</span>
        </div>
        <Sparkline data={summary.sparkline} strokeClassName={trendClass} className="h-16" />
        <div className="flex gap-6 border-t pt-4">
          {summary.allocation.map((item) => (
            <div key={item.label} className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">{item.label}</span>
              <span className="text-sm font-medium tabular-nums">{item.percent}%</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
