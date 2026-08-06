"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import {
  alertRuleIdSchema,
  createAlertRuleSchema,
  updateAlertRuleSchema,
} from "@/features/alerts/schema";
import {
  runAlertCheckForSession,
  runPersonalAlertCheckForSession,
  type AlertCheckResult,
} from "@/features/alerts/trigger-engine";

export async function createAlertRule(
  input: unknown,
): Promise<{ error: string } | { success: true; id: string }> {
  const parsed = createAlertRuleSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview
      ? { success: true, id: `rule-${Date.now()}` }
      : { error: "Not authenticated." };
  }

  const { data, error } = await supabase
    .from("alert_rules")
    .insert({
      user_id: user.id,
      category: parsed.data.category,
      target_label: parsed.data.targetLabel,
      metric_label: parsed.data.metricLabel,
      notification_method: parsed.data.notificationMethod,
      symbol: parsed.data.symbol ?? null,
      alert_type: parsed.data.alertType ?? null,
      target_value: parsed.data.targetValue ?? null,
      alert_name: parsed.data.alertName ?? null,
      enabled: parsed.data.enabled ?? true,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Couldn't create alert." };
  }

  revalidatePath("/alerts");
  return { success: true, id: data.id };
}

/** The holdings-table-style "Edit" flow for an existing price alert — direct field overwrite, not a new row. */
export async function updateAlertRule(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = updateAlertRuleSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("alert_rules")
    .update({
      target_label: parsed.data.targetLabel,
      metric_label: parsed.data.metricLabel,
      notification_method: parsed.data.notificationMethod,
      symbol: parsed.data.symbol,
      alert_type: parsed.data.alertType,
      target_value: parsed.data.targetValue,
      alert_name: parsed.data.alertName ?? null,
      // Editing the threshold changes what "already notified" means —
      // re-arm so the next check evaluates fresh against the new target.
      condition_met: false,
    })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/alerts");
  return { success: true };
}

export async function toggleAlertRule(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = alertRuleIdSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { data: existing, error: fetchError } = await supabase
    .from("alert_rules")
    .select("enabled")
    .eq("id", parsed.data.id)
    .eq("user_id", user.id)
    .single();

  if (fetchError || !existing) {
    return { error: fetchError?.message ?? "Alert not found." };
  }

  const { error } = await supabase
    .from("alert_rules")
    .update({ enabled: !existing.enabled })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/alerts");
  return { success: true };
}

/**
 * The client-triggered "Refresh" button on `/alerts` — the same checks that
 * already run automatically on `/alerts`/`/dashboard` page load (price
 * alerts *and* Personal Alerts), callable on demand without a full page
 * reload. Returns the actual new notifications/rule changes (not just a
 * count) so the caller can merge them straight into
 * `useNotificationsStore`/`useAlertsStore` — those are plain Zustand state,
 * not tied to Next's page cache, so `revalidatePath` alone wouldn't update
 * them. A brand-new Personal Alert rule (first-ever detection) still won't
 * appear in the rules table until the next full load — `updatedRules` only
 * carries state changes for rules the store already knows about, same as
 * every other caller of this shape.
 */
export async function refreshAlerts(): Promise<
  { error: string } | ({ success: true } & AlertCheckResult)
> {
  const { user, isPreview } = await resolveSession();
  if (!user) {
    return isPreview
      ? { success: true, newNotifications: [], updatedRules: [] }
      : { error: "Not authenticated." };
  }

  const [priceResult, personalResult] = await Promise.all([
    runAlertCheckForSession(),
    runPersonalAlertCheckForSession(),
  ]);

  return {
    success: true,
    newNotifications: [...priceResult.newNotifications, ...personalResult.newNotifications],
    updatedRules: [...priceResult.updatedRules, ...personalResult.updatedRules],
  };
}

export async function removeAlertRule(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = alertRuleIdSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("alert_rules")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/alerts");
  return { success: true };
}
