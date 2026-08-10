"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { triggerUserContextBootstrap } from "@/features/background-orchestration/service";
import { watchlistSymbolSchema } from "@/features/watchlist/schema";

export async function addWatchlistSymbol(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = watchlistSymbolSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("watchlist_items")
    .upsert({ user_id: user.id, symbol: parsed.data.symbol }, { onConflict: "user_id,symbol" });

  if (error) {
    return { error: error.message };
  }

  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "watchlist-added" });

  revalidatePath("/watchlist");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function removeWatchlistSymbol(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = watchlistSymbolSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("watchlist_items")
    .delete()
    .eq("user_id", user.id)
    .eq("symbol", parsed.data.symbol);

  if (error) {
    return { error: error.message };
  }

  // Removing the last watchlist symbol is a valid empty state that
  // bootstrap should still be scheduled to reflect, not skipped.
  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "watchlist-removed" });

  revalidatePath("/watchlist");
  revalidatePath("/dashboard");
  return { success: true };
}
