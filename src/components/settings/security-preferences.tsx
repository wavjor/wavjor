"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { updateSecurityPreferences } from "@/features/settings/actions";

const ALERT_TRIGGERS = [
  {
    id: "price",
    label: "Price alerts",
    description: "Notify when a watched asset crosses your target price.",
  },
  {
    id: "ai-signal",
    label: "AI signal alerts",
    description: "Notify when the AI engine flags a new tactical signal.",
  },
  {
    id: "risk",
    label: "Portfolio risk alerts",
    description: "Notify when concentration or drawdown risk increases.",
  },
  {
    id: "news",
    label: "Breaking news alerts",
    description: "Notify on high-impact news for your holdings.",
  },
];

/**
 * Persists to `user_settings` (upsert, via `updateSecurityPreferences`) —
 * each handler sends the *full* current state on every change rather than a
 * partial update, since it's a single row with three fields and this avoids
 * any partial-write ordering concerns.
 */
export function SecurityPreferences({
  defaultTwoFactor = false,
  defaultEmailNotifications = true,
  defaultAlertPreferences = { price: true, "ai-signal": true, risk: true, news: false },
}: {
  defaultTwoFactor?: boolean;
  defaultEmailNotifications?: boolean;
  defaultAlertPreferences?: Record<string, boolean>;
}) {
  const [twoFactor, setTwoFactor] = useState(defaultTwoFactor);
  const [emailNotifications, setEmailNotifications] = useState(defaultEmailNotifications);
  const [triggers, setTriggers] = useState<Record<string, boolean>>(defaultAlertPreferences);

  async function persist(next: {
    twoFactorEnabled: boolean;
    emailAlertsAi: boolean;
    alertPreferences: Record<string, boolean>;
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
    toast.success(
      checked ? "Two-factor authentication enabled." : "Two-factor authentication disabled.",
    );
  }

  async function handleEmailNotificationsChange(checked: boolean) {
    const ok = await persist({
      twoFactorEnabled: twoFactor,
      emailAlertsAi: checked,
      alertPreferences: triggers,
    });
    if (!ok) return;
    setEmailNotifications(checked);
    toast.success(checked ? "Email notifications enabled." : "Email notifications disabled.");
  }

  async function handleTriggerChange(id: string, checked: boolean) {
    const nextTriggers = { ...triggers, [id]: checked };
    const ok = await persist({
      twoFactorEnabled: twoFactor,
      emailAlertsAi: emailNotifications,
      alertPreferences: nextTriggers,
    });
    if (!ok) return;
    setTriggers(nextTriggers);
    toast.success(
      checked
        ? `${id === "ai-signal" ? "AI signal" : id} alerts enabled.`
        : "Alert category disabled.",
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>Two-factor authentication</CardTitle>
          <CardDescription>Add an extra layer of security to your account.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="two-factor" className="flex flex-col items-start gap-0.5">
              <span className="text-sm font-medium">Authenticator app</span>
              <span className="text-muted-foreground text-xs font-normal">
                Require a code from an authenticator app at sign-in.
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
          <CardTitle>Notification channels</CardTitle>
          <CardDescription>Where Wavjor sends account and alert notifications.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="email-notifications" className="flex flex-col items-start gap-0.5">
              <span className="text-sm font-medium">Email notifications</span>
              <span className="text-muted-foreground text-xs font-normal">
                Receive alert and account emails at your registered address.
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
          <CardTitle>Smart Alert triggers</CardTitle>
          <CardDescription>Choose which AI-triggered alert categories are active.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-border/40 divide-y">
            {ALERT_TRIGGERS.map((trigger) => (
              <div
                key={trigger.id}
                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <Label htmlFor={trigger.id} className="flex flex-col items-start gap-0.5">
                  <span className="text-sm font-medium">{trigger.label}</span>
                  <span className="text-muted-foreground text-xs font-normal">
                    {trigger.description}
                  </span>
                </Label>
                <Switch
                  id={trigger.id}
                  checked={triggers[trigger.id]}
                  onCheckedChange={(checked) => handleTriggerChange(trigger.id, checked)}
                  className="shrink-0"
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
