import Link from "next/link";
import { Compass } from "lucide-react";
import { getTranslations } from "next-intl/server";

/**
 * Personal Investment Profile V2 Phase 34 — a subtle, reusable nudge, not a
 * redesign of the Dashboard hierarchy. Renders nothing when the profile is
 * already decision-ready (the common case for any user who's completed
 * onboarding past this phase), so it never adds permanent visual weight for
 * a user who's already answered everything.
 */
export async function InvestmentProfileCta({ decisionReady }: { decisionReady: boolean }) {
  if (decisionReady) return null;
  const t = await getTranslations("dashboard");

  return (
    <Link
      href="/settings/investment-profile"
      className="border-border/60 bg-card/40 hover:bg-card/70 text-muted-foreground hover:text-foreground flex items-center gap-2.5 rounded-lg border px-4 py-2.5 text-sm transition-colors"
    >
      <Compass className="size-4 shrink-0" aria-hidden="true" />
      <span>{t("completeInvestmentProfile")}</span>
    </Link>
  );
}
