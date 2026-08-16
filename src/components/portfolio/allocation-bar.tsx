"use client";

import { PieChart } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricExplainButton } from "@/components/ai/metric-explain-button";
import { formatCurrency } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";

export const SEGMENT_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

/**
 * First real use of the --chart-1..5 tokens — reserved for a future chart
 * library, never wired to any component until now.
 *
 * WAVJOR — Portfolio Page Redesign, Part 5 "Asset Allocation / Exposure":
 * `concentrationSummary` (optional) is the SAME real "largest position +
 * diversification index" sentence `PortfolioIntelligenceSection`'s
 * Structure sub-section already composes from `composePortfolioIntelligenceV2()`
 * — passed down and rendered here instead of re-derived, so the chart and
 * the prose next to it can never disagree.
 */
export function AllocationBar({ concentrationSummary }: { concentrationSummary?: string | null }) {
  const { metrics } = useLivePortfolio();
  const { allocation, diversificationIndex } = metrics;

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-1.5">
            Asset allocation
            <MetricExplainButton
              input={{
                metricKey: "allocation",
                metricLabel: "Asset allocation",
                metricValue:
                  allocation.length > 0
                    ? allocation
                        .map((slice) => `${slice.label} ${slice.percent.toFixed(0)}%`)
                        .join(", ")
                    : "—",
                subject: "your portfolio",
              }}
            />
          </CardTitle>
          <CardDescription>How your portfolio is spread across asset classes.</CardDescription>
        </div>
        {allocation.length > 0 && (
          <div className="shrink-0 text-right">
            <p className="text-muted-foreground flex items-center justify-end gap-1 text-xs font-medium tracking-wide uppercase">
              Diversification
              <MetricExplainButton
                input={{
                  metricKey: "diversification_index",
                  metricLabel: "Diversification Index",
                  metricValue: `${diversificationIndex}/100`,
                  subject: "your portfolio",
                }}
              />
            </p>
            <p className="font-heading text-lg font-semibold tabular-nums">
              {diversificationIndex}/100
            </p>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {allocation.length === 0 ? (
          <EmptyState
            icon={PieChart}
            title="No allocation yet"
            description="Add a holding to see how your portfolio is spread across asset classes."
          />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="border-border/30 flex h-3 w-full overflow-hidden rounded-full border">
              {allocation.map((slice, index) => (
                <div
                  key={slice.label}
                  style={{
                    width: `${slice.percent}%`,
                    backgroundColor: SEGMENT_COLORS[index % SEGMENT_COLORS.length],
                  }}
                  className="h-full first:rounded-l-full last:rounded-r-full"
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {allocation.map((slice, index) => (
                <div key={slice.label} className="flex items-center gap-2 text-sm">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: SEGMENT_COLORS[index % SEGMENT_COLORS.length] }}
                  />
                  <span className="text-muted-foreground">{slice.label}</span>
                  <span className="font-semibold tabular-nums">{slice.percent.toFixed(1)}%</span>
                  <span className="text-muted-foreground tabular-nums">
                    ({formatCurrency(slice.value)})
                  </span>
                </div>
              ))}
            </div>
            {concentrationSummary && (
              <p className="text-muted-foreground border-border/30 border-t pt-3 text-xs leading-relaxed">
                {concentrationSummary}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
