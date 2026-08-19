import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { resolveSession } from "@/lib/session";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { loadPersonalInvestmentProfileForUser } from "@/features/investment-profile/service";
import { buildHolding } from "@/lib/mock-portfolio-data";

export const metadata: Metadata = { title: "Get started" };

export default async function OnboardingPage() {
  const { user, isPreview, supabase } = await resolveSession();

  // The dev-preview demo user has no real profiles row (see dev-preview.ts)
  // and the (app) shell already treats it as fully set up — there's nothing
  // for this wizard to do for it, so send it straight to the new landing
  // page rather than rendering a form with nowhere real to persist to.
  if (isPreview) {
    redirect("/today");
  }
  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: watchlistRows }, { data: portfolio }, defaultProfile] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("onboarding_complete")
        .eq("id", user.id)
        .maybeSingle(),
      supabase.from("watchlist_items").select("symbol").eq("user_id", user.id),
      supabase
        .from("portfolios")
        .select("id, cash_balance")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
      loadPersonalInvestmentProfileForUser(user.id, supabase),
    ]);

  // Belt and suspenders, same reasoning as (app)/layout.tsx: middleware
  // already redirects a completed user away from /onboarding, but this page
  // shouldn't trust that alone either.
  if (profile?.onboarding_complete) {
    redirect("/today");
  }

  let defaultReservedCash = 0;
  let defaultHoldings: ReturnType<typeof buildHolding>[] = [];

  if (portfolio) {
    const [{ data: settingsRow }, { data: holdingRows }] = await Promise.all([
      supabase
        .from("user_settings")
        .select("portfolio_reserved_cash")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("portfolio_holdings").select("*").eq("portfolio_id", portfolio.id),
    ]);

    defaultReservedCash = Number(settingsRow?.portfolio_reserved_cash ?? 0);
    defaultHoldings = (holdingRows ?? []).map((row) =>
      buildHolding({
        symbol: row.symbol,
        name: row.name,
        shares: Number(row.quantity),
        avgPrice: Number(row.purchase_price),
        currentPrice: Number(row.current_price),
        currency: row.currency,
        assetType: row.asset_type,
        costBasisEstimated: row.cost_basis_estimated ?? false,
      }),
    );
  }

  return (
    <OnboardingWizard
      defaultProfile={defaultProfile}
      defaultWatchlistSymbols={(watchlistRows ?? []).map((row) => row.symbol)}
      defaultCashBalance={portfolio ? Number(portfolio.cash_balance) : 0}
      defaultReservedCash={defaultReservedCash}
      defaultActivePortfolioId={portfolio?.id ?? null}
      defaultHoldings={defaultHoldings}
    />
  );
}
