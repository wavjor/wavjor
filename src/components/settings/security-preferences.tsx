"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { updateSecurityPreferences } from "@/features/settings/actions";
import type { SmartAlertPreferenceKey } from "@/features/smart-alerts/preferences";

/**
 * Smart Alerts Preference Audit (Settings/Alerts/Radar/Reliability Master
 * Pass, Part 3) — real root cause found and fixed here: this UI used to
 * write `{price, "ai-signal", risk, news}` into `user_settings.alert_preferences`.
 * Of those four, audited one by one: `price`/`risk`/`news` were pure dead
 * keys — read nowhere in the codebase, so those toggles were a complete
 * no-op. `"ai-signal"` turned out to be REAL, just for a DIFFERENT engine
 * than expected — `background-intelligence/notification-store.ts`'s
 * `isAiSignalAlertsEnabled()` gates whether Background Intelligence
 * (Signal/Radar-derived) items ever materialize into a notification at
 * all, independent of Smart Alerts V3. Kept verbatim (same string key, same
 * default-true semantics) so this toggle's real effect is preserved, only
 * its label/description are corrected to describe what it actually does.
 * The four NEW toggles (`POSITION_CHANGES`/`OPPORTUNITY_CHANGES`/
 * `THESIS_CHANGES`/`CRITICAL_ONLY`) wire up Smart Alerts V3's own real,
 * previously-unreachable filter (`applyAlertPreferenceFilter()`,
 * `features/smart-alerts/preferences.ts`) for the first time — imported
 * directly from that domain module so this UI and the filter can never
 * drift apart again the way the original four did. `ACTIVITY_ONLY_VISIBLE`
 * is a real, tested key (`isActivityOnlyVisible()`) deliberately NOT
 * exposed here yet — nothing reads it on the display side today, so
 * surfacing it would just create a new dead toggle in the other direction.
 */

const BACKGROUND_INTELLIGENCE_KEY = "ai-signal" as const;

type AlertTrigger = {
  id:
    | Extract<
        SmartAlertPreferenceKey,
        "POSITION_CHANGES" | "OPPORTUNITY_CHANGES" | "THESIS_CHANGES" | "CRITICAL_ONLY"
      >
    | typeof BACKGROUND_INTELLIGENCE_KEY;
  /** Opt-out toggles default to `true` — absent means "pass through unchanged," the same honest default each backend consumer already uses. `CRITICAL_ONLY` is the one master override, defaulting `false`. */
  defaultChecked: boolean;
};

/**
 * Settings & Onboarding V1 (Phase 7A) — the Notifications tab shows exactly
 * the 4 toggles the master rebuild prompt asks for (portfolio plan changed /
 * new opportunity found / tracked candidate changed / critical risk) —
 * `BACKGROUND_INTELLIGENCE_KEY` ("ai-signal") is deliberately no longer
 * rendered here (no "every scan"/technical toggle, per that phase's own
 * instruction). The underlying key/column and its real consumer
 * (`background-intelligence/notification-store.ts`) are untouched — this
 * only removes it from THIS page's visible toggle list.
 */
const ALERT_TRIGGERS: AlertTrigger[] = [
  { id: "POSITION_CHANGES", defaultChecked: true },
  { id: "OPPORTUNITY_CHANGES", defaultChecked: true },
  { id: "THESIS_CHANGES", defaultChecked: true },
  { id: "CRITICAL_ONLY", defaultChecked: false },
];

/** Maps each real preference key to its message-key prefix (`{prefix}Label`/`{prefix}Description` in the `smartAlerts` namespace). */
const TRIGGER_MESSAGE_PREFIX: Record<AlertTrigger["id"], string> = {
  [BACKGROUND_INTELLIGENCE_KEY]: "backgroundIntelligence",
  POSITION_CHANGES: "positionChanges",
  OPPORTUNITY_CHANGES: "opportunityChanges",
  THESIS_CHANGES: "thesisChanges",
  CRITICAL_ONLY: "criticalOnly",
};

/**
 * Persists to `user_settings` (upsert, via `updateSecurityPreferences`) —
 * each handler sends the *full* current state on every change rather than a
 * partial update, since it's a single row with three fields and this avoids
 * any partial-write ordering concerns.
 */
/** The Settings UI's own working state spans two independent backend consumers (Smart Alerts V3's typed keys + the legacy-but-real `"ai-signal"` string key) sharing one JSON column — a plain string-keyed record, never over-narrowed to just one consumer's type. */
type AlertTriggerPreferences = Record<AlertTrigger["id"], boolean | undefined>;

export function SecurityPreferences({
  defaultTwoFactor = false,
  defaultEmailNotifications = true,
  defaultAlertPreferences = {},
}: {
  defaultTwoFactor?: boolean;
  defaultEmailNotifications?: boolean;
  defaultAlertPreferences?: Partial<AlertTriggerPreferences>;
}) {
  const t = useTranslations("smartAlerts");
  const [twoFactor, setTwoFactor] = useState(defaultTwoFactor);
  const [emailNotifications, setEmailNotifications] = useState(defaultEmailNotifications);
  const [triggers, setTriggers] =
    useState<Partial<AlertTriggerPreferences>>(defaultAlertPreferences);

  function isChecked(trigger: AlertTrigger): boolean {
    return triggers[trigger.id] ?? trigger.defaultChecked;
  }

  async function persist(next: {
    twoFactorEnabled: boolean;
    emailAlertsAi: boolean;
    alertPreferences: Partial<AlertTriggerPreferences>;
  }) {
    const result = await updateSecurityPreferences(next);
    if ("error" in result) {
      toast.error(result.error);
      return false;
    }
    return true;
  }

  async function handleTwoFactorChange(checked: boolean) {
    const ok = await persist({
      twoFactorEnabled: checked,
      emailAlertsAi: emailNotifications,
      alertPreferences: triggers,
    });
    if (!ok) return;
    setTwoFactor(checked);
    toast.success(checked ? t("twoFactorEnabled") : t("twoFactorDisabled"));
  }

  async function handleEmailNotificationsChange(checked: boolean) {
    const ok = await persist({
      twoFactorEnabled: twoFactor,
      emailAlertsAi: checked,
      alertPreferences: triggers,
    });
    if (!ok) return;
    setEmailNotifications(checked);
    toast.success(checked ? t("emailNotificationsEnabled") : t("emailNotificationsDisabled"));
  }

  async function handleTriggerChange(id: AlertTrigger["id"], checked: boolean) {
    const nextTriggers: Partial<AlertTriggerPreferences> = { ...triggers, [id]: checked };
    const ok = await persist({
      twoFactorEnabled: twoFactor,
      emailAlertsAi: emailNotifications,
      alertPreferences: nextTriggers,
    });
    if (!ok) return;
    setTriggers(nextTriggers);
    toast.success(checked ? t("categoryEnabled") : t("categoryDisabled"));
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>{t("twoFactorTitle")}</CardTitle>
          <CardDescription>{t("twoFactorDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="two-factor" className="flex flex-col items-start gap-0.5">
              <span className="text-sm font-medium">{t("authenticatorApp")}</span>
              <span className="text-muted-foreground text-xs font-normal">
                {t("authenticatorAppHint")}
              </span>
            </Label>
            <Switch
              id="two-factor"
              checked={twoFactor}
              onCheckedChange={handleTwoFactorChange}
              className="shrink-0"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>{t("notificationChannelsTitle")}</CardTitle>
          <CardDescription>{t("notificationChannelsDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="email-notifications" className="flex flex-col items-start gap-0.5">
              <span className="text-sm font-medium">{t("emailNotifications")}</span>
              <span className="text-muted-foreground text-xs font-normal">
                {t("emailNotificationsHint")}
              </span>
            </Label>
            <Switch
              id="email-notifications"
              checked={emailNotifications}
              onCheckedChange={handleEmailNotificationsChange}
              className="shrink-0"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>{t("triggersTitle")}</CardTitle>
          <CardDescription>{t("triggersDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="divide-border/40 divide-y">
            {ALERT_TRIGGERS.map((trigger) => (
              <div
                key={trigger.id}
                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <Label htmlFor={trigger.id} className="flex flex-col items-start gap-0.5">
                  <span className="text-sm font-medium">
                    {t(`${TRIGGER_MESSAGE_PREFIX[trigger.id]}Label`)}
                  </span>
                  <span className="text-muted-foreground text-xs font-normal">
                    {t(`${TRIGGER_MESSAGE_PREFIX[trigger.id]}Description`)}
                  </span>
                </Label>
                <Switch
                  id={trigger.id}
                  checked={isChecked(trigger)}
                  onCheckedChange={(checked) => handleTriggerChange(trigger.id, checked)}
                  className="shrink-0"
                />
              </div>
            ))}
          </div>
          <p className="text-muted-foreground/70 border-border/40 border-t pt-3 text-xs leading-relaxed">
            {t("internalIntelligenceNote")}
          </p>
          <Link href="/alerts" className="text-primary w-fit text-xs font-semibold hover:underline">
            {t("manageAlertRules")} →
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
