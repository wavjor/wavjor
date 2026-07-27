"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { removePositionSchema, savePositionSchema } from "@/features/portfolio/schema";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/** Lazily creates a portfolio row on a user's first write — reads elsewhere (the app shell layout) don't create one just for viewing an empty state. */
async function getOrCreatePortfolioId(
  supabase: SupabaseServerClient,
  userId: string,
): Promise<string | null> {
  const { data: existing } = await supabase
    .from("portfolios")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();

  if (existing) return existing.id;

  const { data: created, error } = await supabase
    .from("portfolios")
    .insert({ user_id: userId })
    .select("id")
    .single();

  if (error || !created) return null;
  return created.id;
}

export async function savePosition(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = savePositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const portfolioId = await getOrCreatePortfolioId(supabase, user.id);
  if (!portfolioId) {
    return { error: "Couldn't load your portfolio." };
  }

  const { error } = await supabase.from("portfolio_holdings").upsert(
    {
      portfolio_id: portfolioId,
      symbol: parsed.data.symbol,
      name: parsed.data.name,
      asset_type: parsed.data.assetType,
      quantity: parsed.data.quantity,
      purchase_price: parsed.data.purchasePrice,
      current_price: parsed.data.currentPrice,
      currency: parsed.data.currency,
    },
    { onConflict: "portfolio_id,symbol" },
  );

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/portfolio");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function removePosition(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = removePositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { data: portfolio } = await supabase
    .from("portfolios")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!portfolio) {
    return { error: "Couldn't find your portfolio." };
  }

  const { error } = await supabase
    .from("portfolio_holdings")
    .delete()
    .eq("portfolio_id", portfolio.id)
    .eq("symbol", parsed.data.symbol);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/portfolio");
  revalidatePath("/dashboard");
  return { success: true };
}
