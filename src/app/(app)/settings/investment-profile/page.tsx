import type { Metadata } from "next";
import { getServerPersonalInvestmentProfileBundle } from "@/features/investment-profile/service";
import { InvestmentProfileForm, InvestmentProfileSummaryCard } from "@/components/settings/investment-profile-form";

export const metadata: Metadata = { title: "Investment Profile" };

export default async function InvestmentProfileSettingsPage() {
  const { profile, completeness } = await getServerPersonalInvestmentProfileBundle();

  return (
    <div className="flex flex-col gap-4">
      <InvestmentProfileSummaryCard profile={profile} completeness={completeness} />
      <InvestmentProfileForm defaultProfile={profile} />
    </div>
  );
}
