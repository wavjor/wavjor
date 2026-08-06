import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AlertsMetrics } from "@/components/alerts/alerts-metrics";
import { AlertRulesTable } from "@/components/alerts/alert-rules-table";
import { CreateAlertModal } from "@/components/alerts/create-alert-modal";
import { RefreshAlertsButton } from "@/components/alerts/refresh-alerts-button";
import {
  runAlertCheckForSession,
  runPersonalAlertCheckForSession,
} from "@/features/alerts/trigger-engine";

export const metadata: Metadata = { title: "Smart Alerts" };

/**
 * Runs both trigger engines once on every full page load (hard refresh/first
 * visit) — see `runAlertCheckForSession`'s own doc comment for why this,
 * not a cron, is what actually checks alerts today; `runPersonalAlertCheckForSession`
 * is the same shape, generalized to Personal Intelligence conditions. Client-side
 * navigation back to this page doesn't re-run either (the shell only hydrates once
 * per session) — that's what `RefreshAlertsButton` is for.
 */
export default async function AlertsPage() {
  await Promise.all([runAlertCheckForSession(), runPersonalAlertCheckForSession()]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Smart Alerts"
        description="Price, volatility, and AI-generated portfolio risk rules."
        action={
          <div className="flex items-center gap-2">
            <RefreshAlertsButton />
            <CreateAlertModal />
          </div>
        }
      />
      <AlertsMetrics />
      <AlertRulesTable />
    </div>
  );
}
