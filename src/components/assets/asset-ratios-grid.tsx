import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricExplainButton } from "@/components/ai/metric-explain-button";
import type { AssetDetailSummary } from "@/lib/market-data";

type RatioKey =
  | "peRatio"
  | "pbRatio"
  | "roe"
  | "roa"
  | "debtToEquity"
  | "currentRatio"
  | "grossMargin"
  | "operatingMargin"
  | "profitMargin";

/** `metricKey` matches `deterministic-provider.ts`'s `METRIC_DEFINITIONS` lookup — kept in sync manually since there's no shared enum for metric keys yet (nine entries, low churn). */
const ROWS: { key: RatioKey; metricKey: string; label: string; isPercent?: boolean }[] = [
  { key: "peRatio", metricKey: "pe_ratio", label: "P/E" },
  { key: "pbRatio", metricKey: "pb_ratio", label: "P/B" },
  { key: "roe", metricKey: "roe", label: "ROE", isPercent: true },
  { key: "roa", metricKey: "roa", label: "ROA", isPercent: true },
  { key: "debtToEquity", metricKey: "debt_to_equity", label: "Debt/Equity" },
  { key: "currentRatio", metricKey: "current_ratio", label: "Current Ratio" },
  { key: "grossMargin", metricKey: "gross_margin", label: "Gross Margin", isPercent: true },
  {
    key: "operatingMargin",
    metricKey: "operating_margin",
    label: "Operating Margin",
    isPercent: true,
  },
  { key: "profitMargin", metricKey: "profit_margin", label: "Net Margin", isPercent: true },
];

/** All nine values come from the same single `/stable/ratios-ttm` fetch already made for the header's P/E — a stock-only concept, so crypto naturally shows "—" across the board, never a fabricated ratio. */
export function AssetRatiosGrid({ detail }: { detail: AssetDetailSummary }) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle>Ratios</CardTitle>
        <CardDescription>Trailing-twelve-month valuation and profitability ratios.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {ROWS.map(({ key, metricKey, label, isPercent }) => {
            const value = detail[key];
            const formattedValue =
              value !== null
                ? isPercent
                  ? `${(value * 100).toFixed(1)}%`
                  : value.toFixed(2)
                : "—";
            return (
              <div key={key} className="flex flex-col gap-1">
                <span className="text-muted-foreground flex items-center gap-1 text-xs font-medium tracking-wide uppercase">
                  {label}
                  <MetricExplainButton
                    input={{
                      metricKey,
                      metricLabel: label,
                      metricValue: formattedValue,
                      subject: `${detail.symbol} (${detail.name})`,
                    }}
                  />
                </span>
                <span className="font-heading text-lg font-semibold tabular-nums">
                  {formattedValue}
                </span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
