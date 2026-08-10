import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * The write-side port `notification-materialization.ts` runs against —
 * same interface/in-memory/Supabase split as every other repository in
 * this codebase (`SignalRepository`, `RadarRepository`,
 * `OrchestrationRepository`). Deliberately narrow: it exposes exactly the
 * five operations materialization needs, nothing shaped like a general
 * `alert_rules`/`notifications` client, so the pure orchestration logic in
 * `notification-materialization.ts` is fully testable without any Supabase
 * mocking.
 */

export type BackgroundIntelligenceNotificationRule = {
  id: string;
  /** `background-intelligence:<signalId-or-radarSituationId>` — the stable dedup identity. */
  alertName: string;
  /** Edge-trigger state — same semantics as every other `alert_rules` row in this codebase (see `features/alerts/trigger-engine.ts`). */
  conditionMet: boolean;
};

export interface BackgroundNotificationRepository {
  /** `user_settings.alert_preferences["ai-signal"]` — the existing, previously-decorative Settings toggle now gates this. Defaults to `true` (matches the Settings UI's own default) when no row/key exists yet. */
  isAiSignalAlertsEnabled(userId: string): Promise<boolean>;
  /** Every existing `category='background-intelligence'` rule for this user — the full dedup ledger. */
  listRules(userId: string): Promise<BackgroundIntelligenceNotificationRule[]>;
  /** Creates a new rule row (`condition_met: false`); returns its id. */
  createRule(params: {
    userId: string;
    alertName: string;
    targetLabel: string;
    metricLabel: string;
    symbol: string | null;
  }): Promise<string>;
  setConditionMet(ruleId: string, conditionMet: boolean): Promise<void>;
  insertNotification(params: {
    userId: string;
    ruleId: string;
    title: string;
    message: string;
    symbol: string | null;
  }): Promise<void>;
}

const DEFAULT_AI_SIGNAL_ALERTS_ENABLED = true;

export function createInMemoryBackgroundNotificationRepository(seed?: {
  aiSignalEnabled?: Record<string, boolean>;
}): BackgroundNotificationRepository & {
  /** Test-only inspection — never called by `notification-materialization.ts`. */
  getRules(): (BackgroundIntelligenceNotificationRule & { userId: string })[];
  getNotifications(): {
    userId: string;
    ruleId: string;
    title: string;
    message: string;
    symbol: string | null;
  }[];
} {
  const rules = new Map<string, BackgroundIntelligenceNotificationRule & { userId: string }>();
  const notifications: {
    userId: string;
    ruleId: string;
    title: string;
    message: string;
    symbol: string | null;
  }[] = [];
  let nextId = 1;

  return {
    async isAiSignalAlertsEnabled(userId) {
      return seed?.aiSignalEnabled?.[userId] ?? DEFAULT_AI_SIGNAL_ALERTS_ENABLED;
    },
    async listRules(userId) {
      return [...rules.values()].filter((rule) => rule.userId === userId);
    },
    async createRule({ userId, alertName }) {
      const id = `rule-${nextId++}`;
      rules.set(id, { id, userId, alertName, conditionMet: false });
      return id;
    },
    async setConditionMet(ruleId, conditionMet) {
      const rule = rules.get(ruleId);
      if (rule) rule.conditionMet = conditionMet;
    },
    async insertNotification({ userId, ruleId, title, message, symbol }) {
      notifications.push({ userId, ruleId, title, message, symbol });
    },
    getRules: () => [...rules.values()],
    getNotifications: () => [...notifications],
  };
}

/**
 * Production implementation — service-role client only (this always runs
 * from the sessionless background pipeline, never from a request with a
 * real `auth.uid()`), mirroring `signal-engine/repository.ts`'s write
 * discipline: `alert_rules`/`notifications` writes here are always
 * server-computed, never client-supplied input.
 */
export function createSupabaseBackgroundNotificationRepository(
  adminClient: SupabaseClient<Database>,
): BackgroundNotificationRepository {
  return {
    async isAiSignalAlertsEnabled(userId) {
      const { data } = await adminClient
        .from("user_settings")
        .select("alert_preferences")
        .eq("user_id", userId)
        .maybeSingle();
      const value = data?.alert_preferences?.["ai-signal"];
      return typeof value === "boolean" ? value : DEFAULT_AI_SIGNAL_ALERTS_ENABLED;
    },

    async listRules(userId) {
      const { data, error } = await adminClient
        .from("alert_rules")
        .select("id, alert_name, condition_met")
        .eq("user_id", userId)
        .eq("category", "background-intelligence")
        .eq("is_ai_generated", true)
        .not("alert_name", "is", null);
      if (error) throw new Error(`alert_rules listRules failed: ${error.message}`);
      return (data ?? [])
        .filter((row): row is typeof row & { alert_name: string } => row.alert_name !== null)
        .map((row) => ({ id: row.id, alertName: row.alert_name, conditionMet: row.condition_met }));
    },

    async createRule({ userId, alertName, targetLabel, metricLabel, symbol }) {
      const { data, error } = await adminClient
        .from("alert_rules")
        .insert({
          user_id: userId,
          category: "background-intelligence",
          target_label: targetLabel,
          metric_label: metricLabel,
          notification_method: "push",
          is_ai_generated: true,
          alert_name: alertName,
          symbol,
          condition_met: false,
        })
        .select("id")
        .single();
      if (error || !data) {
        throw new Error(`alert_rules createRule failed: ${error?.message ?? "no row returned"}`);
      }
      return data.id;
    },

    async setConditionMet(ruleId, conditionMet) {
      const { error } = await adminClient
        .from("alert_rules")
        .update({ condition_met: conditionMet })
        .eq("id", ruleId);
      if (error) throw new Error(`alert_rules setConditionMet failed: ${error.message}`);
    },

    async insertNotification({ userId, ruleId, title, message, symbol }) {
      const { error } = await adminClient.from("notifications").insert({
        user_id: userId,
        type: "system",
        title,
        message,
        symbol,
        alert_rule_id: ruleId,
      });
      if (error) throw new Error(`notifications insertNotification failed: ${error.message}`);
    },
  };
}
