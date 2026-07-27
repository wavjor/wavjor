import { redirect } from "next/navigation";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import { resolveSession } from "@/lib/session";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppTopbar } from "@/components/layout/app-topbar";
import { AddPositionModal } from "@/components/portfolio/add-position-modal";
import { AppDataHydrator } from "@/components/layout/app-data-hydrator";
import { buildHolding, mockHoldings, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import { formatRelativeTime } from "@/lib/utils";
import { mockAlertRules, type AlertRule } from "@/lib/mock-alerts-data";

const DEV_PREVIEW_WATCHLIST = ["NVDA", "BTC", "AAPL"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { email, holdings, cashBalance, watchlistSymbols, alertRules, isPreview, isAdmin } =
    await loadShellData();

  return (
    <div className="flex min-h-svh">
      <AppDataHydrator
        holdings={holdings}
        cashBalance={cashBalance}
        watchlistSymbols={watchlistSymbols}
        alertRules={alertRules}
      />
      <AppSidebar isAdmin={isAdmin} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopbar email={email} isPreview={isPreview} isAdmin={isAdmin} />
        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
      <AddPositionModal />
    </div>
  );
}

/**
 * One combined fetch for the whole authenticated shell: the signed-in
 * user's email (topbar) plus their real portfolio/watchlist/alerts (hydrates
 * the three Zustand stores so every page under the shell sees the same real
 * data instead of each one fetching independently). A real session always
 * wins — dev-preview's demo data only shows up when `resolveSession()`
 * finds no real user at all (see `lib/session.ts`).
 */
async function loadShellData(): Promise<{
  email: string;
  holdings: PortfolioHolding[];
  cashBalance: number;
  watchlistSymbols: string[];
  alertRules: AlertRule[];
  isPreview: boolean;
  /** Drives the sidebar's "Admin Panel" link — real `profiles.admin_role IN ('admin', 'super_admin')` check, never true for the dev-preview demo user (no real profile row). */
  isAdmin: boolean;
}> {
  const { user, isPreview, supabase } = await resolveSession();

  if (isPreview) {
    return {
      email: DEV_PREVIEW_USER.email,
      holdings: mockHoldings,
      cashBalance: 6242.5,
      watchlistSymbols: DEV_PREVIEW_WATCHLIST,
      alertRules: mockAlertRules,
      isPreview: true,
      isAdmin: false,
    };
  }

  // Belt and suspenders: middleware already redirects unauthenticated
  // requests away from this route group, but a layout that renders
  // authenticated-only UI should never trust that alone.
  if (!user) {
    redirect("/login");
  }

  const [{ data: portfolio }, { data: watchlistRows }, { data: alertRows }, { data: profile }] =
    await Promise.all([
      supabase.from("portfolios").select("id, cash_balance").eq("user_id", user.id).maybeSingle(),
      supabase.from("watchlist_items").select("symbol").eq("user_id", user.id),
      supabase.from("alert_rules").select("*").eq("user_id", user.id),
      supabase.from("profiles").select("admin_role").eq("id", user.id).maybeSingle(),
    ]);
  const isAdmin = profile?.admin_role === "admin" || profile?.admin_role === "super_admin";

  let holdings: PortfolioHolding[] = [];
  let cashBalance = 0;

  if (portfolio) {
    cashBalance = Number(portfolio.cash_balance);
    const { data: holdingRows } = await supabase
      .from("portfolio_holdings")
      .select("*")
      .eq("portfolio_id", portfolio.id);

    holdings = (holdingRows ?? []).map((row) =>
      buildHolding({
        symbol: row.symbol,
        name: row.name,
        shares: Number(row.quantity),
        avgPrice: Number(row.purchase_price),
        currentPrice: Number(row.current_price),
        currency: row.currency,
        assetType: row.asset_type,
      }),
    );
  }

  const watchlistSymbols = (watchlistRows ?? []).map((row) => row.symbol);

  const alertRules: AlertRule[] = (alertRows ?? []).map((row) => ({
    id: row.id,
    category: row.category,
    targetLabel: row.target_label,
    metricLabel: row.metric_label,
    notificationMethod: row.notification_method,
    enabled: row.enabled,
    lastTriggered: row.last_triggered_at ? formatRelativeTime(row.last_triggered_at) : null,
    triggeredToday: row.triggered_today,
    isAiGenerated: row.is_ai_generated,
  }));

  return {
    email: user.email ?? "",
    holdings,
    cashBalance,
    watchlistSymbols,
    alertRules,
    isPreview: false,
    isAdmin,
  };
}
