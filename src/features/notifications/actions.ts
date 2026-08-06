"use server";

import { resolveSession } from "@/lib/session";
import { notificationIdSchema } from "@/features/notifications/schema";

export async function markNotificationRead(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = notificationIdSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("notifications")
    .update({ read: true })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  return { success: true };
}

export async function markAllNotificationsRead(): Promise<{ error: string } | { success: true }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("notifications")
    .update({ read: true })
    .eq("user_id", user.id)
    .eq("read", false);

  if (error) {
    return { error: error.message };
  }

  return { success: true };
}
