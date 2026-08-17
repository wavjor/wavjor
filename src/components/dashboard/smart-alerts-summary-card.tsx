"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useNotificationsStore } from "@/stores/notifications-store";
import { formatRelativeTime } from "@/lib/utils";

/**
 * Final Design Implementation Pass — a compact Dashboard summary of Smart
 * Alerts, reusing the already-hydrated `useNotificationsStore` (real data,
 * loaded once in `(app)/layout.tsx` — no new fetch, no new engine run).
 * Shows only `smart_alert`-type notifications; "important" = HIGH/CRITICAL
 * severity, matching the same vocabulary `features/smart-alerts` already
 * uses. Full list lives at `/alerts` — this is intentionally a summary,
 * never a duplicate of that page.
 */
export function SmartAlertsSummaryCard() {
  const t = useTranslations("dashboard");
  const notifications = useNotificationsStore((state) => state.notifications);
  const smartAlerts = notifications.filter((n) => n.type === "smart_alert");
  const important = smartAlerts.filter((n) => n.severity === "HIGH" || n.severity === "CRITICAL");
  const topAlerts = [...important, ...smartAlerts.filter((n) => !important.includes(n))].slice(0, 2);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          {t("smartAlertsTitle")}
          {important.length > 0 && (
            <Badge variant="loss" className="ml-auto">
              {t("importantCount", { count: important.length })}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {topAlerts.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noAlertsRightNow")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {topAlerts.map((alert) => (
              <li key={alert.id} className="flex items-start justify-between gap-3 text-sm">
                <span className="text-foreground/85 leading-snug">{alert.title}</span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {formatRelativeTime(alert.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/alerts" className="text-primary text-xs font-semibold">
          {t("viewAll")}
        </Link>
      </CardContent>
    </Card>
  );
}
