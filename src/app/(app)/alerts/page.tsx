import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AlertsMetrics } from "@/components/alerts/alerts-metrics";
import { AlertRulesTable } from "@/components/alerts/alert-rules-table";
import { CreateAlertModal } from "@/components/alerts/create-alert-modal";

export const metadata: Metadata = { title: "Smart Alerts" };

export default function AlertsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Smart Alerts"
        description="Price, volatility, and AI-generated portfolio risk rules."
        action={<CreateAlertModal />}
      />
      <AlertsMetrics />
      <AlertRulesTable />
    </div>
  );
}
