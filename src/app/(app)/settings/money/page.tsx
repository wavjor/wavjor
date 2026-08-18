import type { Metadata } from "next";
import { MoneySettingsSummary } from "@/components/settings/money-settings-summary";

export const metadata: Metadata = { title: "Money Settings" };

export default function MoneySettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <MoneySettingsSummary />
    </div>
  );
}
