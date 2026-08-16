import type { SmartAlert, SmartAlertCategory } from "@/features/smart-alerts/types";

/**
 * Smart Alerts V3 (11.5) — the alert preferences DOMAIN layer. Audited
 * before writing this: `user_settings.alert_preferences` (a generic
 * `Record<string, boolean>` JSON column) is already written by Settings
 * (`features/settings/actions.ts`) but was NEVER read anywhere in the
 * Smart Alerts pipeline — a real, silent gap, same shape as Personalization
 * V3's `liquidityConstraint` finding. The pre-existing UI keys
 * (`price`/`ai-signal`/`portfolio-risk`/`news`) predate the current
 * `SmartAlertCategory` taxonomy and are a Settings UI concern this phase
 * does not touch (no visual redesign). This module defines a SEPARATE,
 * additive set of keys that map directly onto real, already-computed
 * `SmartAlert` fields — written into the SAME generic JSON column (no
 * migration), read here for the first time.
 *
 * Downgrade-only, same discipline as `delivery-policy.ts`: a disabled
 * preference never deletes an alert, only demotes it to `ACTIVITY_ONLY`
 * (still in Activity/history, never externally delivered) — and CRITICAL
 * severity is never suppressed by a category preference (mirrors
 * `delivery-policy.ts`'s own "never suppress a CRITICAL escalation" rule).
 */

export const SMART_ALERT_PREFERENCE_KEYS = [
  "CRITICAL_ONLY",
  "POSITION_CHANGES",
  "OPPORTUNITY_CHANGES",
  "THESIS_CHANGES",
  "ACTIVITY_ONLY_VISIBLE",
] as const;

export type SmartAlertPreferenceKey = (typeof SMART_ALERT_PREFERENCE_KEYS)[number];

export type SmartAlertPreferences = Partial<Record<SmartAlertPreferenceKey, boolean>>;

/**
 * The ONE place raw `user_settings.alert_preferences` JSON (a generic
 * `Record<string, boolean>` column that may still carry legacy/unrelated
 * keys — see this module's own doc comment on the `price`/`ai-signal`/
 * `risk`/`news` keys a previous Settings UI wrote) gets narrowed down to
 * only the keys this domain actually understands. Both the Settings page
 * (building UI defaults) and `persistence.ts` (loading preferences for the
 * real delivery pipeline) call this — a single shared allowlist so they
 * can never again silently drift onto two different key sets the way the
 * original bug happened.
 */
export function pickRealAlertPreferences(raw: Record<string, unknown> | null | undefined): SmartAlertPreferences {
  const result: SmartAlertPreferences = {};
  if (!raw) return result;
  for (const key of SMART_ALERT_PREFERENCE_KEYS) {
    if (typeof raw[key] === "boolean") result[key] = raw[key] as boolean;
  }
  return result;
}

const POSITION_CHANGE_CATEGORIES: ReadonlySet<SmartAlertCategory> = new Set([
  "POSITION_RISK",
  "POSITION_RECOVERY",
  "DECISION_CHANGED",
  "PROFILE_OR_PORTFOLIO_RISK",
]);
const OPPORTUNITY_CHANGE_CATEGORIES: ReadonlySet<SmartAlertCategory> = new Set([
  "NEW_OPPORTUNITY",
  "OPPORTUNITY_WEAKENED",
]);
const THESIS_CHANGE_CATEGORIES: ReadonlySet<SmartAlertCategory> = new Set(["THESIS_WARNING"]);

function downgradeToActivityOnly(alert: SmartAlert): SmartAlert {
  return { ...alert, dashboardEligible: false, notificationEligible: false, deliveryLevel: "ACTIVITY_ONLY" };
}

/**
 * `null`/absent preferences (the honest default — no `alert_preferences`
 * row, or none of these specific keys set yet) passes every alert through
 * completely unchanged — this is an OPT-OUT model, never opt-in, so a user
 * who has never touched notification settings keeps getting exactly
 * today's behavior.
 */
export function applyAlertPreferenceFilter(
  alerts: SmartAlert[],
  preferences: SmartAlertPreferences | null | undefined,
): SmartAlert[] {
  if (!preferences) return alerts;

  return alerts.map((alert) => {
    if (alert.severity === "CRITICAL") return alert; // never suppressed by preference

    if (preferences.CRITICAL_ONLY === true) {
      return downgradeToActivityOnly(alert);
    }
    if (preferences.POSITION_CHANGES === false && POSITION_CHANGE_CATEGORIES.has(alert.category)) {
      return downgradeToActivityOnly(alert);
    }
    if (preferences.OPPORTUNITY_CHANGES === false && OPPORTUNITY_CHANGE_CATEGORIES.has(alert.category)) {
      return downgradeToActivityOnly(alert);
    }
    if (preferences.THESIS_CHANGES === false && THESIS_CHANGE_CATEGORIES.has(alert.category)) {
      return downgradeToActivityOnly(alert);
    }
    return alert;
  });
}

/**
 * `ACTIVITY_ONLY_VISIBLE` is a READ-side concern (does a history/activity
 * surface show `ACTIVITY_ONLY`-level items to this user at all), not a
 * delivery-eligibility one — kept as a separate, explicit helper rather
 * than folded into `applyAlertPreferenceFilter` so it's never accidentally
 * applied to the wrong stage. Defaults to visible (`true`) — hiding your
 * own history is an explicit opt-out, not a silent default.
 */
export function isActivityOnlyVisible(preferences: SmartAlertPreferences | null | undefined): boolean {
  return preferences?.ACTIVITY_ONLY_VISIBLE !== false;
}
