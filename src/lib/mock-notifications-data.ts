/**
 * Dev-preview-only seed data (same role as `mockHoldings`/`mockAlertRules`)
 * — real notifications always come from the `notifications` table, created
 * by `features/alerts/trigger-engine.ts` when a price alert first fires.
 */
export type NotificationType = "price_alert" | "system" | "smart_alert";

/** Smart Alerts V2 — mirrors `SmartAlertSeverity`; `null` for every notification type other than `smart_alert`, which has no severity concept. */
export type NotificationSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | null;

export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  symbol: string | null;
  alertRuleId: string | null;
  read: boolean;
  createdAt: string;
  severity?: NotificationSeverity;
};

export type NotificationDirection = "up" | "down" | "neutral";

/**
 * The `notifications` table has no direction column, so this infers up/down
 * from the message text every real notification writer
 * (`features/alerts/trigger-engine.ts`) already produces deterministically
 * ("crossed above/below target", or a signed "+X%"/"-X%" move) — lets the UI
 * show the right icon/color per row instead of a hardcoded green up-arrow on
 * every notification regardless of what actually happened.
 */
export function deriveNotificationDirection(
  notification: Pick<AppNotification, "title" | "message">,
): NotificationDirection {
  const text = `${notification.title} ${notification.message}`;
  if (/crossed below/i.test(text)) return "down";
  if (/crossed above/i.test(text)) return "up";
  const signedPercent = text.match(/([+-])\d+(\.\d+)?%/);
  if (signedPercent) return signedPercent[1] === "-" ? "down" : "up";
  return "neutral";
}

export const mockNotifications: AppNotification[] = [
  {
    id: "notif-1",
    type: "price_alert",
    title: "NVDA crossed above target",
    message: "NVDA is now $142.18, above your $140.00 target.",
    symbol: "NVDA",
    alertRuleId: null,
    read: false,
    createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  },
  {
    id: "notif-2",
    type: "price_alert",
    title: "BTC crossed below target",
    message: "BTC is now $96,482.50, below your $98,000.00 target.",
    symbol: "BTC",
    alertRuleId: null,
    read: true,
    createdAt: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
  },
];
