"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";

const SEGMENT_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

/** First real use of the --chart-1..5 tokens — reserved for a future chart library, never wired to any component until now. Reused on both /portfolio and the Dashboard. */
export function AllocationBar() {
  const { metrics } = useLivePortfolio();
  const { allocation } = metrics;

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle>Asset allocation</CardTitle>
        <CardDescription>How your portfolio is spread across asset classes.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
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
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
