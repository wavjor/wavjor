import { Building2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCompactNumber, formatWholeNumber } from "@/lib/utils";
import type { AssetDetailSummary } from "@/lib/market-data";

/** Every field here comes from the same `/stable/profile` fetch already made for the header's name/price — crypto (and any 402'd symbol) legitimately has none of it, since FMP's profile endpoint doesn't cover crypto (confirmed live, see `market-data.ts`'s `getAssetCore` comment), so this renders an honest unavailable state rather than blank fields. */
export function AssetCompanyInfo({ detail }: { detail: AssetDetailSummary }) {
  const hasProfile = Boolean(detail.description || detail.sector || detail.industry);

  if (!hasProfile) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
        <CardHeader>
          <CardTitle>Company information</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Building2}
            title="Company profile unavailable"
            description="Not available for this asset (e.g. crypto), or unsupported on the current provider plan."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle>Company information</CardTitle>
        {(detail.sector || detail.industry) && (
          <CardDescription>
            {[detail.sector, detail.industry].filter(Boolean).join(" · ")}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {detail.description && (
          <p className="text-muted-foreground text-sm leading-relaxed">{detail.description}</p>
        )}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Market cap
            </span>
            <span className="text-sm font-semibold">{formatCompactNumber(detail.marketCap)}</span>
          </div>
          {detail.country && (
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Country
              </span>
              <span className="text-sm font-semibold">{detail.country}</span>
            </div>
          )}
          {detail.exchange && (
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Exchange
              </span>
              <span className="text-sm font-semibold">{detail.exchange}</span>
            </div>
          )}
          {detail.employees !== null && (
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Employees
              </span>
              <span className="text-sm font-semibold">{formatWholeNumber(detail.employees)}</span>
            </div>
          )}
          {detail.website && (
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Website
              </span>
              <a
                href={detail.website}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary truncate text-sm font-semibold hover:underline"
              >
                {detail.website.replace(/^https?:\/\//, "")}
              </a>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
