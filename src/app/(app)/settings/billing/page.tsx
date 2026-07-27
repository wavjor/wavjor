import type { Metadata } from "next";
import { BillingOverview } from "@/components/settings/billing-overview";

export const metadata: Metadata = { title: "Billing & Plans" };

export default function BillingSettingsPage() {
  return <BillingOverview />;
}
