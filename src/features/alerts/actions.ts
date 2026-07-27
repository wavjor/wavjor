"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { alertRuleIdSchema, createAlertRuleSchema } from "@/features/alerts/schema";

export async function createAlertRule(
  input: unknown,
): Promise<{ error: string } | { success: true; id: string }> {
  const parsed = createAlertRuleSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true, id: `rule-${Date.now()}` } : { error: "Not authenticated." };
  }

  const { data, error } = await supabase
    .from("alert_rules")
    .insert({
      user_id: user.id,
      category: parsed.data.category,
      target_label: parsed.data.targetLabel,
      metric_label: parsed.data.metricLabel,
      notification_method: parsed.data.notificationMethod,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Couldn't create alert." };
  }

  revalidatePath("/alerts");
  return { success: true, id: data.id };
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
