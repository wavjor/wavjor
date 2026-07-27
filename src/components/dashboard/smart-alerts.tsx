import { AlertTriangle, Info, TrendingUp, Zap, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { mockSmartAlerts, type SmartAlertSeverity } from "@/lib/mock-dashboard-data";

const SEVERITY_TONE: Record<SmartAlertSeverity, { icon: LucideIcon; className: string }> = {
  opportunity: { icon: TrendingUp, className: "bg-gain/10 text-gain" },
  risk: { icon: AlertTriangle, className: "bg-loss/10 text-loss" },
  info: { icon: Info, className: "bg-primary/10 text-primary" },
};

/**
 * The AI acting on the user's own watchlist/portfolio — distinct from News
 * (market headlines). No subscription/routing logic yet, just the UI shell.
 */
export function SmartAlerts({ className }: { className?: string }) {
  return (
    <Card
      className={cn(
        "bg-card/70 relative overflow-hidden shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="via-gold/50 pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent to-transparent"
      />
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Zap
            className="text-gold size-4 shrink-0 drop-shadow-[0_0_12px_color-mix(in_oklch,var(--gold)_50%,transparent)]"
            aria-hidden="true"
          />
          Smart alerts
        </CardTitle>
        <CardDescription>AI-triggered alerts from your watchlist and portfolio.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="divide-border/30 divide-y">
          {mockSmartAlerts.map((alert, index) => {
            const tone = SEVERITY_TONE[alert.severity];
            const Icon = tone.icon;
            return (
              <div
                key={alert.id}
                style={{ animationDelay: `${index * 60}ms` }}
                className="animate-in fade-in hover:bg-muted/40 -mx-2 flex items-start gap-3 rounded-lg px-2 py-3 transition-colors duration-500 first:pt-0 last:pb-0"
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full",
                    tone.className,
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold">{alert.title}</p>
                    {alert.relatedSymbol && (
                      <Badge variant="outline" className="shrink-0">
                        {alert.relatedSymbol}
                      </Badge>
                    )}
                  </div>
                  <p className="text-muted-foreground text-xs leading-relaxed">{alert.description}</p>
                </div>
                <span className="text-muted-foreground shrink-0 text-[10px] whitespace-nowrap">
                  {alert.triggeredAt}
                </span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
