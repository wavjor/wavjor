import { redirect } from "next/navigation";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import { resolveSession } from "@/lib/session";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppTopbar } from "@/components/layout/app-topbar";
import { BottomNav } from "@/components/layout/bottom-nav";
import { AddPositionModal } from "@/components/portfolio/add-position-modal";
import { AddToPositionModal } from "@/components/portfolio/add-to-position-modal";
import { ReducePositionModal } from "@/components/portfolio/reduce-position-modal";
import { ClosePositionModal } from "@/components/portfolio/close-position-modal";
import { CorrectPositionModal } from "@/components/portfolio/correct-position-modal";
import { RemovePositionDialog } from "@/components/portfolio/remove-position-dialog";
import { AppDataHydrator } from "@/components/layout/app-data-hydrator";
import { buildHolding, mockHoldings, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import { formatRelativeTime } from "@/lib/utils";
import { mockAlertRules, type AlertRule } from "@/lib/mock-alerts-data";
import { mockNotifications, type AppNotification } from "@/lib/mock-notifications-data";
import type { PortfolioSummary } from "@/stores/portfolio-store";

const DEV_PREVIEW_WATCHLIST = ["NVDA", "BTC", "AAPL"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const {
    email,
    avatarUrl,
    holdings,
    cashBalance,
    reservedCash,
    portfolios,
    activePortfolioId,
    watchlistSymbols,
    alertRules,
    notifications,
    isPreview,
    isAdmin,
  } = await loadShellData();

  return (
    <div className="flex min-h-svh">
      {/* Mobile/Accessibility/Trust V1 (Phase 13) — WCAG 2.4.1 "Bypass
          Blocks": lets keyboard users jump past the sidebar/topbar nav
          straight to page content instead of tabbing through every nav item
          on every route. Invisible until focused. */}
      <a
        href="#main-content"
        className="bg-background text-foreground focus-visible:ring-ring sr-only rounded-md border px-4 py-2 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus-visible:ring-2 focus-visible:outline-none"
      >
        Skip to main content
      </a>
      <AppDataHydrator
        holdings={holdings}
        cashBalance={cashBalance}
        reservedCash={reservedCash}
        portfolios={portfolios}
        activePortfolioId={activePortfolioId}
        watchlistSymbols={watchlistSymbols}
        alertRules={alertRules}
        notifications={notifications}
      />
      <AppSidebar isAdmin={isAdmin} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopbar email={email} avatarUrl={avatarUrl} isPreview={isPreview} isAdmin={isAdmin} />
        <main id="main-content" className="flex-1 overflow-y-auto p-4 pb-20 md:p-6 md:pb-6">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
      <BottomNav />
      <AddPositionModal />
      <AddToPositionModal />
      <ReducePositionModal />
      <ClosePositionModal />
      <CorrectPositionModal />
      <RemovePositionDialog />
    </div>
  );
}

/**
 * One combined fetch for the whole authenticated shell: the signed-in
 * user's email (topbar) plus their real portfolio/watchlist/alerts/
 * notifications (hydrates the Zustand stores so every page under the shell
 * sees the same real data instead of each one fetching independently). A
 * real session always wins — dev-preview's demo data only shows up when
 * `resolveSession()` finds no real user at all (see `lib/session.ts`).
 */
async function loadShellData(): Promise<{
  email: string;
  avatarUrl: string | null;
  holdings: PortfolioHolding[];
  cashBalance: number;
  reservedCash: number;
  portfolios: PortfolioSummary[];
  activePortfolioId: string | null;
  watchlistSymbols: string[];
  alertRules: AlertRule[];
  notifications: AppNotification[];
  isPreview: boolean;
  isAdmin: boolean;
}> {
  const { user, isPreview, supabase } = await resolveSession();

  if (isPreview) {
    return {
      email: DEV_PREVIEW_USER.email,
      avatarUrl: null,
      holdings: mockHoldings,
      cashBalance: 6242.5,
      reservedCash: 0,
      portfolios: [
        { id: "preview", name: "Main Portfolio", description: null, cashBalance: 6242.5 },
      ],
      activePortfolioId: "preview",
      watchlistSymbols: DEV_PREVIEW_WATCHLIST,
      alertRules: mockAlertRules,
      notifications: mockNotifications,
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

  const [
    { data: portfolioRows },
    { data: watchlistRows },
    { data: alertRows },
    { data: notificationRows },
    { data: profile },
    { data: settingsRow },
  ] = await Promise.all([
    supabase
      .from("portfolios")
      .select("id, name, description, cash_balance")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
    supabase.from("watchlist_items").select("symbol").eq("user_id", user.id),
    // Excludes "background-intelligence" rows — those are internal
    // notification-dedup bookkeeping (features/alerts/trigger-engine.ts's
    // materializeBackgroundIntelligenceNotifications), never a user-managed
    // alert rule; the Dashboard already renders those via its own
    // BackgroundIntelligenceItem prop (WavjorWatching's backgroundItems),
    // so including them here would double them up in useAlertsStore.
    supabase
      .from("alert_rules")
      .select("*")
      .eq("user_id", user.id)
      .in("category", ["price", "portfolio-risk"]),
    supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("profiles")
      .select("admin_role, onboarding_complete, avatar_url")
      .eq("id", user.id)
      .maybeSingle(),
    // Portfolio Redesign V1 — the new ledger's reserve preference, hydrated
    // alongside cash_balance so deployable cash is correct on first paint.
    // Distinct from deployable_capital_reserved_cash (Cash / Deployable
    // Capital V1) — that one is read separately by
    // features/investment-profile/service.ts, never here.
    supabase
      .from("user_settings")
      .select("portfolio_reserved_cash")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  const isAdmin = profile?.admin_role === "admin" || profile?.admin_role === "super_admin";
  const reservedCash = Number(settingsRow?.portfolio_reserved_cash ?? 0);

  // Belt and suspenders, same as the !user check above: middleware already
  // bounces an incomplete-onboarding user to /onboarding, but this shell
  // renders authenticated app UI and shouldn't trust that alone.
  if (!profile?.onboarding_complete) {
    redirect("/onboarding");
  }

  const portfolios: PortfolioSummary[] = (portfolioRows ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    cashBalance: Number(row.cash_balance),
  }));
  const activePortfolio = portfolios[0] ?? null;

  let holdings: PortfolioHolding[] = [];
  let cashBalance = 0;

  if (activePortfolio) {
    cashBalance = activePortfolio.cashBalance;
    const { data: holdingRows } = await supabase
      .from("portfolio_holdings")
      .select("*")
      .eq("portfolio_id", activePortfolio.id);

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

  const alertRules: AlertRule[] = (alertRows ?? [])
    .filter(
      (row): row is typeof row & { category: "price" | "portfolio-risk" } =>
        row.category === "price" || row.category === "portfolio-risk",
    )
    .map((row) => ({
      id: row.id,
      category: row.category,
      targetLabel: row.target_label,
      metricLabel: row.metric_label,
      notificationMethod: row.notification_method,
      enabled: row.enabled,
      lastTriggered: row.last_triggered_at ? formatRelativeTime(row.last_triggered_at) : null,
      triggeredToday: row.triggered_today,
      isAiGenerated: row.is_ai_generated,
      createdAt: row.created_at,
      symbol: row.symbol,
      alertType: row.alert_type,
      targetValue: row.target_value === null ? null : Number(row.target_value),
      alertName: row.alert_name,
      conditionMet: row.condition_met,
    }));

  const notifications: AppNotification[] = (notificationRows ?? []).map((row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    symbol: row.symbol,
    alertRuleId: row.alert_rule_id,
    read: row.read,
    createdAt: row.created_at,
    severity: row.severity,
  }));

  return {
    email: user.email ?? "",
    avatarUrl: profile?.avatar_url ?? null,
    holdings,
    cashBalance,
    reservedCash,
    portfolios,
    activePortfolioId: activePortfolio?.id ?? null,
    watchlistSymbols,
    alertRules,
    notifications,
    isPreview: false,
    isAdmin,
  };
}
