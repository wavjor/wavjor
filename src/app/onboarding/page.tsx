import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { resolveSession } from "@/lib/session";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { loadPersonalInvestmentProfileForUser } from "@/features/investment-profile/service";

export const metadata: Metadata = { title: "Get started" };

export default async function OnboardingPage() {
  const { user, isPreview, supabase } = await resolveSession();

  // The dev-preview demo user has no real profiles row (see dev-preview.ts)
  // and the (app) shell already treats it as fully set up — there's nothing
  // for this wizard to do for it, so send it straight to the dashboard
  // rather than rendering a form with nowhere real to persist to.
  if (isPreview) {
    redirect("/dashboard");
  }
  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: settings }, { data: watchlistRows }, { data: portfolio }, defaultProfile] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("full_name, onboarding_complete")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("user_settings")
        .select("timezone, preferred_currency, investment_interests")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("watchlist_items").select("symbol").eq("user_id", user.id),
      supabase.from("portfolios").select("name").eq("user_id", user.id).maybeSingle(),
      loadPersonalInvestmentProfileForUser(user.id, supabase),
    ]);

  // Belt and suspenders, same reasoning as (app)/layout.tsx: middleware
  // already redirects a completed user away from /onboarding, but this page
  // shouldn't trust that alone either.
  if (profile?.onboarding_complete) {
    redirect("/dashboard");
  }

  return (
    <OnboardingWizard
      defaultFullName={profile?.full_name ?? ""}
      defaultTimezone={settings?.timezone ?? null}
      defaultPreferredCurrency={settings?.preferred_currency ?? "USD"}
      defaultInterests={settings?.investment_interests ?? []}
      defaultProfile={defaultProfile}
      defaultWatchlistSymbols={(watchlistRows ?? []).map((row) => row.symbol)}
      defaultPortfolioName={portfolio?.name ?? null}
    />
  );
}
