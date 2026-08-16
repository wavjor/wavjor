import type { Metadata } from "next";
import { resolveSession } from "@/lib/session";
import { SecurityForm } from "@/components/settings/security-form";
import { SecurityPreferences } from "@/components/settings/security-preferences";
import { pickRealAlertPreferences } from "@/features/smart-alerts/preferences";

export const metadata: Metadata = { title: "Security & Notifications" };

/**
 * `alert_preferences` is one generic JSON column shared by two independent
 * real consumers: Smart Alerts V3's typed keys (`pickRealAlertPreferences()`
 * — the canonical allowlist that domain module owns) and the legacy-but-
 * real `"ai-signal"` string key `background-intelligence/notification-store.ts`
 * still reads directly. Combining them here (rather than folding
 * `"ai-signal"` into the Smart Alerts domain type) keeps each consumer's
 * own key set owned by the module that actually reads it.
 */
function pickDisplayedAlertPreferences(raw: Record<string, boolean> | null | undefined) {
  const smartAlertsV3 = pickRealAlertPreferences(raw);
  const aiSignal = typeof raw?.["ai-signal"] === "boolean" ? raw["ai-signal"] : undefined;
  return { ...smartAlertsV3, "ai-signal": aiSignal };
}

export default async function SecuritySettingsPage() {
  let defaultTwoFactor = false;
  let defaultEmailNotifications = true;
  let defaultAlertPreferences = pickDisplayedAlertPreferences(null);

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
      defaultAlertPreferences = pickDisplayedAlertPreferences(settings.alert_preferences);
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
