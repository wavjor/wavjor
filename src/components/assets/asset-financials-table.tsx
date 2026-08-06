import { Receipt } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCompactNumber } from "@/lib/utils";
import type { AssetFinancials } from "@/lib/market-data";

function formatSignedCompact(value: number, currencyPrefix: string): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}${currencyPrefix}${formatCompactNumber(Math.abs(value))}`;
}

const ROWS: { key: keyof AssetFinancials; label: string }[] = [
  { key: "revenue", label: "Revenue" },
  { key: "grossProfit", label: "Gross Profit" },
  { key: "operatingIncome", label: "Operating Income" },
  { key: "netIncome", label: "Net Income" },
  { key: "ebitda", label: "EBITDA" },
  { key: "freeCashFlow", label: "Free Cash Flow" },
];

/**
 * `financials` comes straight from `getAssetFinancials()` (income-statement
 * + cash-flow-statement) — untested territory on this app's FMP plan (only
 * quote/profile/ratios-ttm are confirmed working), so this renders an
 * honest unavailable state rather than a broken table if every field comes
 * back null, and never fabricates a number for a missing one.
 */
export function AssetFinancialsTable({
  financials,
  currency,
}: {
  financials: AssetFinancials | null;
  currency: "USD" | "TRY";
}) {
  const hasAnyValue =
    financials !== null && Object.values(financials).some((value) => value !== null);

  if (!hasAnyValue) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
        <CardHeader>
          <CardTitle>Financials</CardTitle>
          <CardDescription>Latest reported income-statement figures.</CardDescription>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Receipt}
            title="Financials unavailable"
            description="This data isn't available for this asset on the current provider plan."
          />
        </CardContent>
      </Card>
    );
  }

  const currencyPrefix = currency === "TRY" ? "₺" : "$";

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle>Financials</CardTitle>
        <CardDescription>Latest reported income-statement figures.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {ROWS.map(({ key, label }) => {
            const value = financials?.[key] ?? null;
            return (
              <div key={key} className="flex flex-col gap-1">
                <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  {label}
                </span>
                <span className="font-heading text-lg font-semibold tabular-nums">
                  {value !== null ? formatSignedCompact(value, currencyPrefix) : "—"}
                </span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
