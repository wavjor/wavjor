import type { Metadata } from "next";
import { Gauge, ShieldCheck, Users } from "lucide-react";
import { SectionHeader } from "@/components/ui/section-header";
import { StatCard } from "@/components/ui/stat-card";
import { getAdminOverviewStats } from "@/features/admin/data";
import { getOrchestrationDiagnostics } from "@/features/admin/orchestration-diagnostics";
import { formatCompactNumber } from "@/lib/utils";
import { TrafficAnalyticsCard } from "@/components/admin/traffic-analytics-card";
import { SystemHealthCard } from "@/components/admin/system-health-card";
import { PipelineDiagnosticsCard } from "@/components/admin/pipeline-diagnostics-card";
import { RadarDiagnosticsCard } from "@/components/admin/radar-diagnostics-card";
import { RadarScanCyclesCard } from "@/components/admin/radar-scan-cycles-card";
import {
  getRadarCoverageDiagnostics,
  getRecentGlobalScanCycles,
  getLastSuccessByAssetClass,
} from "@/features/admin/radar-diagnostics";
import { AccountDeletionAdminCard } from "@/components/admin/account-deletion-admin-card";
import { getAccountDeletionAdminOverview } from "@/features/account-deletion/actions";
import { LegalDocumentsAdminCard } from "@/components/admin/legal-documents-admin-card";
import { listCurrentLegalDocumentVersions } from "@/features/legal/repository";
import { requirePanelAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Admin Overview · Wavjor" };

export default async function AdminOverviewPage() {
  const admin = await requirePanelAdmin();
  const [
    { totalUsers, planDistribution, staffCount, fmpDailyUsage, marketDataHealth, aiProviderStatus },
    orchestrationDiagnostics,
    radarDiagnostics,
    recentScanCycles,
    lastSuccessByAssetClass,
    accountDeletionOverview,
    legalDocumentVersions,
  ] = await Promise.all([
    getAdminOverviewStats(),
    getOrchestrationDiagnostics(),
    getRadarCoverageDiagnostics(),
    getRecentGlobalScanCycles(),
    getLastSuccessByAssetClass(),
    getAccountDeletionAdminOverview(),
    listCurrentLegalDocumentVersions(createAdminClient()),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <SectionHeader eyebrow="Traffic" title="Live visitor metrics" />
        <TrafficAnalyticsCard />
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeader
          eyebrow="System"
          title="Registered users & subscription distribution"
          description="Free vs. Pro vs. Enterprise, from the real profiles.plan column."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Total registered users"
            value={formatCompactNumber(totalUsers)}
            icon={Users}
          />
          <StatCard
            label="Free plan"
            value={formatCompactNumber(planDistribution.free)}
            description={`${totalUsers > 0 ? Math.round((planDistribution.free / totalUsers) * 100) : 0}% of users`}
          />
          <StatCard
            label="Pro plan"
            value={formatCompactNumber(planDistribution.pro)}
            description={`${totalUsers > 0 ? Math.round((planDistribution.pro / totalUsers) * 100) : 0}% of users`}
          />
          <StatCard
            label="Enterprise plan"
            value={formatCompactNumber(planDistribution.enterprise)}
            description={`${totalUsers > 0 ? Math.round((planDistribution.enterprise / totalUsers) * 100) : 0}% of users`}
          />
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeader eyebrow="API" title="FMP quota & system health" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            label="FMP calls today"
            value={formatCompactNumber(fmpDailyUsage?.count ?? 0)}
            icon={Gauge}
            description="Global count across all users — per-user breakdown isn't tracked yet."
          />
          <StatCard
            label="Staff accounts"
            value={formatCompactNumber(staffCount)}
            icon={ShieldCheck}
          />
          <SystemHealthCard health={marketDataHealth} aiProviderStatus={aiProviderStatus} />
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeader
          eyebrow="Diagnostics"
          title="Background orchestration pipeline"
          description="pg_cron -> pg_net -> the internal orchestration run endpoint — real run history, not a synthetic ping."
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <PipelineDiagnosticsCard diagnostics={orchestrationDiagnostics} />
          <RadarDiagnosticsCard diagnostics={radarDiagnostics} />
          <RadarScanCyclesCard cycles={recentScanCycles} lastSuccessByAssetClass={lastSuccessByAssetClass} />
          <AccountDeletionAdminCard
            pending={accountDeletionOverview.pending}
            history={accountDeletionOverview.history}
            isSuperAdmin={admin.adminRole === "super_admin"}
          />
          <LegalDocumentsAdminCard
            versions={legalDocumentVersions}
            isSuperAdmin={admin.adminRole === "super_admin"}
          />
        </div>
      </section>
    </div>
  );
}
