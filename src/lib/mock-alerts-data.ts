/**
 * Mock data for the `/alerts` page — user-configured trigger *rules*
 * ("notify me if..."), distinct from `mockSmartAlerts` (mock-dashboard-data.ts)
 * and per-asset `AssetAlert` (mock-assets-data.ts), which are already-fired
 * AI observations, read-only. This is the thing that produces those.
 */
export type AlertRuleCategory = "price" | "portfolio-risk";

export type NotificationMethod = "push" | "email" | "sms";

/** The three MVP condition types the real trigger engine (`features/alerts/trigger-engine.ts`) can evaluate — "portfolio-risk"/AI rows have none of these (no engine exists for that category yet). */
export type AlertType = "price_above" | "price_below" | "percent_change";

export type AlertRule = {
  id: string;
  category: AlertRuleCategory;
  targetLabel: string;
  metricLabel: string;
  notificationMethod: NotificationMethod;
  enabled: boolean;
  lastTriggered: string | null;
  triggeredToday: boolean;
  isAiGenerated: boolean;
  createdAt: string | null;
  /** Structured fields the trigger engine reads — null for "portfolio-risk"/AI rows. */
  symbol: string | null;
  alertType: AlertType | null;
  targetValue: number | null;
  alertName: string | null;
  /** Edge-trigger state — true while the condition has fired and stayed true; see the trigger engine's duplicate-protection comment. */
  conditionMet: boolean;
};

export const mockAlertRules: AlertRule[] = [
  {
    id: "rule-1",
    category: "price",
    targetLabel: "BTC",
    metricLabel: "Price above $100,000",
    notificationMethod: "push",
    enabled: true,
    lastTriggered: null,
    triggeredToday: false,
    isAiGenerated: false,
    createdAt: null,
    symbol: "BTC",
    alertType: "price_above",
    targetValue: 100000,
    alertName: null,
    conditionMet: false,
  },
  {
    id: "rule-2",
    category: "price",
    targetLabel: "NVDA",
    metricLabel: "Daily move of 5% or more",
    notificationMethod: "push",
    enabled: true,
    lastTriggered: "3 hr ago",
    triggeredToday: true,
    isAiGenerated: false,
    createdAt: null,
    symbol: "NVDA",
    alertType: "percent_change",
    targetValue: 5,
    alertName: null,
    conditionMet: true,
  },
  {
    id: "rule-3",
    category: "price",
    targetLabel: "AAPL",
    metricLabel: "Price below $200.00",
    notificationMethod: "email",
    enabled: false,
    lastTriggered: null,
    triggeredToday: false,
    isAiGenerated: false,
    createdAt: null,
    symbol: "AAPL",
    alertType: "price_below",
    targetValue: 200,
    alertName: null,
    conditionMet: false,
  },
  {
    id: "rule-4",
    category: "portfolio-risk",
    targetLabel: "Portfolio",
    metricLabel: "Technology sector concentration above 50%",
    notificationMethod: "push",
    enabled: true,
    lastTriggered: "1 day ago",
    triggeredToday: false,
    isAiGenerated: true,
    createdAt: null,
    symbol: null,
    alertType: null,
    targetValue: null,
    alertName: null,
    conditionMet: false,
  },
  {
    id: "rule-5",
    category: "portfolio-risk",
    targetLabel: "Market",
    metricLabel: "Macro sentiment shifts bearish",
    notificationMethod: "email",
    enabled: true,
    lastTriggered: null,
    triggeredToday: false,
    isAiGenerated: true,
    createdAt: null,
    symbol: null,
    alertType: null,
    targetValue: null,
    alertName: null,
    conditionMet: false,
  },
  {
    id: "rule-6",
    category: "portfolio-risk",
    targetLabel: "THYAO",
    metricLabel: "BIST currency risk elevated",
    notificationMethod: "push",
    enabled: false,
    lastTriggered: "6 hr ago",
    triggeredToday: true,
    isAiGenerated: true,
    createdAt: null,
    symbol: null,
    alertType: null,
    targetValue: null,
    alertName: null,
    conditionMet: false,
  },
];
