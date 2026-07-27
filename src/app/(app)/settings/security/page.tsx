import type { Metadata } from "next";
import { resolveSession } from "@/lib/session";
import { SecurityForm } from "@/components/settings/security-form";
import { SecurityPreferences } from "@/components/settings/security-preferences";

export const metadata: Metadata = { title: "Security & Notifications" };

const DEFAULT_ALERT_PREFERENCES: Record<string, boolean> = {
  price: true,
  "ai-signal": true,
  risk: true,
  news: false,
};

export default async function SecuritySettingsPage() {
  let defaultTwoFactor = false;
  let defaultEmailNotifications = true;
  let defaultAlertPreferences = DEFAULT_ALERT_PREFERENCES;

  const { user, isPreview, supabase } = await resolveSession();

  if (!isPreview && user) {
    const { data: settings } = await supabase
      .from("user_settings")
      .select("two_factor_enabled, email_alerts_ai, alert_preferences")
      .eq("user_id", user.id)
      .maybeSingle();

    if (settings) {
      defaultTwoFactor = settings.two_factor_enabled;
      defaultEmailNotifications = settings.email_alerts_ai;
      defaultAlertPreferences = { ...DEFAULT_ALERT_PREFERENCES, ...settings.alert_preferences };
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <SecurityForm />
      <SecurityPreferences
        defaultTwoFactor={defaultTwoFactor}
        defaultEmailNotifications={defaultEmailNotifications}
        defaultAlertPreferences={defaultAlertPreferences}
      />
    </div>
  );
}
