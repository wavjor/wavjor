"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { triggerUserContextBootstrap } from "@/features/background-orchestration/service";
import {
  createPortfolioSchema,
  removePositionSchema,
  savePositionSchema,
  sellPositionSchema,
  setupPortfolioSchema,
} from "@/features/portfolio/schema";
import {
  addToPositionSchema,
  closePositionSchema,
  correctPositionSchema,
  openPositionSchema,
  reducePositionSchema,
  updateMoneySettingsSchema,
} from "@/features/portfolio/position-schema";
import {
  addToPositionAtomic,
  applyMoneySettingsUpdate,
  closePositionAtomic,
  correctPositionAtomic,
  getHoldingSnapshot,
  normalizeOpenOrAddQuantity,
  normalizeReduceQuantity,
  openPositionAtomic,
  reducePositionAtomic,
} from "@/features/portfolio/position-service";
import type { PositionOperationErrorCode } from "@/features/portfolio/position-types";
import { clearCandidateTrackingOnPositionOpened } from "@/features/radar-tracking/service";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Ownership is already enforced by RLS on both `portfolios` and
 * `portfolio_holdings` (the real client here is the anon-key + user-session
 * client, not service-role — see `lib/supabase/server.ts`), so a mismatched
 * `portfolioId` can never actually read/write another user's row regardless
 * of this check. This exists for a clear, early error message instead of a
 * silent "0 rows affected" no-op — never trust a client-supplied
 * `portfolioId` without it.
 */
async function verifyPortfolioOwnership(
  supabase: SupabaseServerClient,
  portfolioId: string,
  userId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("portfolios")
    .select("id")
    .eq("id", portfolioId)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

/**
 * Lazily creates a portfolio row on a user's first write — reads elsewhere
 * (the app shell layout) don't create one just for viewing an empty state.
 * `name` is only used on the create branch (e.g. from onboarding's
 * "Portfolio Setup" step); an existing portfolio is never renamed here.
 * `.order().limit(1)` before `.maybeSingle()`: a user can now own more than
 * one portfolio (see `createPortfolio`), so this always resolves to their
 * first/oldest one specifically, rather than erroring on multiple rows.
 */
async function getOrCreatePortfolioId(
  supabase: SupabaseServerClient,
  userId: string,
  name?: string,
): Promise<string | null> {
  const { data: existing } = await supabase
    .from("portfolios")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existing) return existing.id;

  const { data: created, error } = await supabase
    .from("portfolios")
    .insert(name ? { user_id: userId, name } : { user_id: userId })
    .select("id")
    .single();

  if (error || !created) return null;
  return created.id;
}

/**
 * A genuine buy/sell action, not an upsert-by-form-values overwrite: when
 * `mode` is "buy" and the symbol is already held in this portfolio, the new
 * shares are merged into the existing position with a weighted-average
 * cost, matching how average cost is supposed to work (e.g. 10 @ $100 then
 * 10 @ $120 → 20 @ $110), not silently replaced by whatever the form
 * happened to submit. `mode: "edit"` (the holdings table's "Edit" action)
 * stays a direct overwrite — the user is correcting a mistake, not adding
 * shares, so no averaging applies there.
 */
export async function savePosition(
  input: unknown,
): Promise<{ error: string } | { success: true; quantity: number; purchasePrice: number }> {
  const parsed = savePositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview
      ? { success: true, quantity: parsed.data.quantity, purchasePrice: parsed.data.purchasePrice }
      : { error: "Not authenticated." };
  }

  const owns = await verifyPortfolioOwnership(supabase, parsed.data.portfolioId, user.id);
  if (!owns) {
    return { error: "Portfolio not found." };
  }

  let quantity = parsed.data.quantity;
  let purchasePrice = parsed.data.purchasePrice;
  let costBasisEstimated = parsed.data.costBasisEstimated;

  if (parsed.data.mode === "buy") {
    const { data: existingHolding } = await supabase
      .from("portfolio_holdings")
      .select("quantity, purchase_price, cost_basis_estimated")
      .eq("portfolio_id", parsed.data.portfolioId)
      .eq("symbol", parsed.data.symbol)
      .maybeSingle();

    if (existingHolding) {
      const existingQuantity = Number(existingHolding.quantity);
      const existingCost = Number(existingHolding.purchase_price);
      const mergedQuantity = existingQuantity + parsed.data.quantity;
      quantity = mergedQuantity;
      purchasePrice =
        mergedQuantity > 0
          ? (existingQuantity * existingCost + parsed.data.quantity * parsed.data.purchasePrice) /
            mergedQuantity
          : parsed.data.purchasePrice;
      // If any contributing lot's cost was estimated, the blended average is only as good as its weakest link.
      costBasisEstimated =
        Boolean(existingHolding.cost_basis_estimated) || parsed.data.costBasisEstimated;
    }
  }

  const { error } = await supabase.from("portfolio_holdings").upsert(
    {
      portfolio_id: parsed.data.portfolioId,
      symbol: parsed.data.symbol,
      name: parsed.data.name,
      asset_type: parsed.data.assetType,
      quantity,
      purchase_price: purchasePrice,
      current_price: parsed.data.currentPrice,
      currency: parsed.data.currency,
      cost_basis_estimated: costBasisEstimated,
      // Only ever included when the caller supplies it (the onboarding
      // "existing position" import) — omitting the key entirely on every
      // other caller means Postgres's upsert leaves an already-set
      // `opened_at` untouched, never silently nulled out.
      ...(parsed.data.openedAt ? { opened_at: parsed.data.openedAt } : {}),
    },
    { onConflict: "portfolio_id,symbol" },
  );

  if (error) {
    return { error: error.message };
  }

  // Material portfolio change — request a fresh prepared Signal/Radar
  // state. Fires only after the write above succeeded.
  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "holding-saved" });

  revalidatePath("/portfolio");
  revalidatePath("/today");
  return { success: true, quantity, purchasePrice };
}

/** Onboarding's "Portfolio Setup" step — creates the user's first portfolio with a chosen name, or renames it if one already exists (e.g. the user went back and resubmitted this step). Always targets the user's oldest portfolio, never creates a second one — use `createPortfolio` for that. Returns the resolved `portfolioId` (additive — this is the only caller) so the step can immediately open the real Add Position modal against it, per Personal Investment Profile V2 Phase 16. */
export async function setupPortfolio(
  input: unknown,
): Promise<{ error: string } | { success: true; portfolioId: string | null }> {
  const parsed = setupPortfolioSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true, portfolioId: null } : { error: "Not authenticated." };
  }

  const { data: existing } = await supabase
    .from("portfolios")
    .select("id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  let portfolioId: string | null;

  if (existing) {
    const { error } = await supabase
      .from("portfolios")
      .update({ name: parsed.data.name })
      .eq("id", existing.id);
    if (error) {
      return { error: error.message };
    }
    portfolioId = existing.id;
  } else {
    portfolioId = await getOrCreatePortfolioId(supabase, user.id, parsed.data.name);
    if (!portfolioId) {
      return { error: "Couldn't create your portfolio." };
    }
  }

  revalidatePath("/portfolio");
  revalidatePath("/today");
  return { success: true, portfolioId };
}

/** The Portfolio page's explicit "New portfolio" action — always inserts a new row, unlike `setupPortfolio`/`getOrCreatePortfolioId` which resolve to the user's existing (oldest) one. This is how a user ends up with more than one portfolio. */
export async function createPortfolio(input: unknown): Promise<
  | { error: string }
  | {
      success: true;
      portfolio: { id: string; name: string; description: string | null };
    }
> {
  const parsed = createPortfolioSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    if (isPreview) {
      return {
        success: true,
        portfolio: {
          id: "preview",
          name: parsed.data.name,
          description: parsed.data.description ?? null,
        },
      };
    }
    return { error: "Not authenticated." };
  }

  const { data: created, error } = await supabase
    .from("portfolios")
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      description: parsed.data.description ?? null,
    })
    .select("id, name, description")
    .single();

  if (error || !created) {
    return { error: error?.message ?? "Couldn't create portfolio." };
  }

  // A brand-new portfolio is a material context change even before any
  // holding is added — request a fresh prepared state.
  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "portfolio-created" });

  revalidatePath("/portfolio");
  revalidatePath("/today");
  return {
    success: true,
    portfolio: { id: created.id, name: created.name, description: created.description },
  };
}

/** Powers the portfolio switcher — fetches one specific portfolio's holdings/cash balance, verifying it actually belongs to the caller first (see `verifyPortfolioOwnership`). */
export async function getPortfolioHoldings(portfolioId: string): Promise<
  | { error: string }
  | {
      success: true;
      cashBalance: number;
      holdings: {
        symbol: string;
        name: string;
        quantity: number;
        purchasePrice: number;
        currentPrice: number;
        currency: "USD" | "TRY";
        assetType: "equity" | "crypto" | "commodity" | "cash";
        /** Personal Investment Profile V2 Phase 16/43 — true when `purchasePrice` is a neutral placeholder, not a real cost basis. Future P/L-aware guidance must treat this holding's unrealized P/L as unreliable. */
        costBasisEstimated: boolean;
      }[];
    }
> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview
      ? { success: true, cashBalance: 0, holdings: [] }
      : { error: "Not authenticated." };
  }

  const { data: portfolio } = await supabase
    .from("portfolios")
    .select("id, cash_balance")
    .eq("id", portfolioId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!portfolio) {
    return { error: "Portfolio not found." };
  }

  const { data: holdingRows, error } = await supabase
    .from("portfolio_holdings")
    .select("*")
    .eq("portfolio_id", portfolio.id);

  if (error) {
    return { error: error.message };
  }

  return {
    success: true,
    cashBalance: Number(portfolio.cash_balance),
    holdings: (holdingRows ?? []).map((row) => ({
      symbol: row.symbol,
      name: row.name,
      quantity: Number(row.quantity),
      purchasePrice: Number(row.purchase_price),
      currentPrice: Number(row.current_price),
      currency: row.currency,
      assetType: row.asset_type,
      costBasisEstimated: Boolean(row.cost_basis_estimated),
    })),
  };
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

  const owns = await verifyPortfolioOwnership(supabase, parsed.data.portfolioId, user.id);
  if (!owns) {
    return { error: "Portfolio not found." };
  }

  const { error } = await supabase
    .from("portfolio_holdings")
    .delete()
    .eq("portfolio_id", parsed.data.portfolioId)
    .eq("symbol", parsed.data.symbol);

  if (error) {
    return { error: error.message };
  }

  // Removing a holding is a material change too — even if the portfolio
  // becomes empty as a result, that's a valid state bootstrap should
  // reflect, not a reason to skip scheduling it.
  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "holding-removed" });

  revalidatePath("/portfolio");
  revalidatePath("/today");
  return { success: true };
}

/**
 * A real sell, distinct from `removePosition` (which deletes a holding
 * outright regardless of size — the holdings table's quick "Remove"
 * action). `quantity` must be positive and can't exceed what's actually
 * held; a full-quantity sell removes the row, a partial sell reduces
 * `quantity` and leaves `purchase_price` (average cost) untouched — selling
 * some shares doesn't change the average cost basis of the ones still held.
 */
export async function sellHolding(input: unknown): Promise<{ error: string } | { success: true }> {
  const parsed = sellPositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const owns = await verifyPortfolioOwnership(supabase, parsed.data.portfolioId, user.id);
  if (!owns) {
    return { error: "Portfolio not found." };
  }

  const { data: holding } = await supabase
    .from("portfolio_holdings")
    .select("quantity")
    .eq("portfolio_id", parsed.data.portfolioId)
    .eq("symbol", parsed.data.symbol)
    .maybeSingle();

  if (!holding) {
    return { error: "Position not found." };
  }

  const currentQuantity = Number(holding.quantity);
  if (parsed.data.quantity > currentQuantity) {
    return { error: "You can't sell more than you hold." };
  }

  const remaining = currentQuantity - parsed.data.quantity;

  if (remaining <= 0) {
    const { error } = await supabase
      .from("portfolio_holdings")
      .delete()
      .eq("portfolio_id", parsed.data.portfolioId)
      .eq("symbol", parsed.data.symbol);
    if (error) {
      return { error: error.message };
    }
  } else {
    const { error } = await supabase
      .from("portfolio_holdings")
      .update({ quantity: remaining })
      .eq("portfolio_id", parsed.data.portfolioId)
      .eq("symbol", parsed.data.symbol);
    if (error) {
      return { error: error.message };
    }
  }

  // Covers both a partial sell (quantity/cost basis unchanged) and a full
  // sell (position removed) — either way the portfolio materially changed.
  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "holding-sold" });

  revalidatePath("/portfolio");
  revalidatePath("/today");
  return { success: true };
}

// ---------------------------------------------------------------------------
// Money & Transaction Foundation V1 — real, ledger-backed position
// operations (see position-service.ts / position-schema.ts /
// 20260819000000_position_transaction_ledger_v1.sql). Deliberately additive:
// savePosition/sellHolding/removePosition above are untouched — the
// Portfolio page still calls them until Phase 2 redesigns that UI onto
// these new operations. Note these five actions are non-functional against
// the currently-linked production database until that migration is
// actually applied (same "created locally, not yet applied" state as
// decision-tracking's persistence migration) — a call surfaces the raw
// Postgres "function does not exist" error via the normal `{ error }`
// shape, never a thrown exception.
// ---------------------------------------------------------------------------

const POSITION_ERROR_MESSAGES: Record<PositionOperationErrorCode, string> = {
  PORTFOLIO_NOT_FOUND: "Portfolio not found.",
  POSITION_ALREADY_EXISTS: "You already hold this symbol — use Add to Position instead.",
  POSITION_NOT_FOUND: "Position not found.",
  INSUFFICIENT_DEPLOYABLE_CASH: "This exceeds your deployable cash.",
  EXCEEDS_HELD_QUANTITY: "You can't reduce more than you hold.",
};

export async function openPosition(input: unknown): Promise<
  | { error: string }
  | {
      success: true;
      holdingId: string;
      quantity: number;
      purchasePrice: number;
      cashBalance: number;
      transactionId: string;
    }
> {
  const parsed = openPositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  const quantity = normalizeOpenOrAddQuantity(
    parsed.data.sizeMode,
    parsed.data.sizeValue,
    parsed.data.executionPrice,
  );

  if (!user) {
    if (isPreview) {
      return {
        success: true,
        holdingId: "preview",
        quantity,
        purchasePrice: parsed.data.executionPrice,
        cashBalance: 0,
        transactionId: "preview",
      };
    }
    return { error: "Not authenticated." };
  }

  const result = await openPositionAtomic(supabase, {
    portfolioId: parsed.data.portfolioId,
    symbol: parsed.data.symbol,
    name: parsed.data.name,
    assetType: parsed.data.assetType,
    quantity,
    executionPrice: parsed.data.executionPrice,
    openedAt: parsed.data.openedAt,
    currency: parsed.data.currency,
    currentPrice: parsed.data.currentPrice,
    recommendationEventId: parsed.data.recommendationEventId,
    recommendedAmount: parsed.data.recommendedAmount,
  });

  if (!result.success) {
    return { error: POSITION_ERROR_MESSAGES[result.errorCode] };
  }

  // Radar Tracking Foundation V1 — Global Position Transition Rule: a
  // symbol that just became a real owned position can no longer also be a
  // Radar "candidate" (watchlist_items row) — see
  // features/radar-tracking/service.ts's doc comment for why this is a
  // plain delete rather than a status/resolved column. Best-effort: a
  // failure here never blocks the (already-committed) position open.
  await clearCandidateTrackingOnPositionOpened(supabase, user.id, parsed.data.symbol);

  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "position-opened" });
  revalidatePath("/portfolio");
  revalidatePath("/today");
  revalidatePath("/radar");
  return {
    success: true,
    holdingId: result.holdingId,
    quantity: result.quantity,
    purchasePrice: result.purchasePrice,
    cashBalance: result.cashBalance,
    transactionId: result.transactionId,
  };
}

export async function addToPosition(input: unknown): Promise<
  | { error: string }
  | {
      success: true;
      holdingId: string;
      quantity: number;
      purchasePrice: number;
      cashBalance: number;
      transactionId: string;
    }
> {
  const parsed = addToPositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  const quantity = normalizeOpenOrAddQuantity(
    parsed.data.sizeMode,
    parsed.data.sizeValue,
    parsed.data.executionPrice,
  );

  if (!user) {
    if (isPreview) {
      return {
        success: true,
        holdingId: "preview",
        quantity,
        purchasePrice: parsed.data.executionPrice,
        cashBalance: 0,
        transactionId: "preview",
      };
    }
    return { error: "Not authenticated." };
  }

  const result = await addToPositionAtomic(supabase, {
    portfolioId: parsed.data.portfolioId,
    symbol: parsed.data.symbol,
    quantity,
    executionPrice: parsed.data.executionPrice,
    transactionDate: parsed.data.transactionDate,
    currentPrice: parsed.data.currentPrice,
    recommendationEventId: parsed.data.recommendationEventId,
    recommendedAmount: parsed.data.recommendedAmount,
  });

  if (!result.success) {
    return { error: POSITION_ERROR_MESSAGES[result.errorCode] };
  }

  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "position-added" });
  revalidatePath("/portfolio");
  revalidatePath("/today");
  return {
    success: true,
    holdingId: result.holdingId,
    quantity: result.quantity,
    purchasePrice: result.purchasePrice,
    cashBalance: result.cashBalance,
    transactionId: result.transactionId,
  };
}

export async function reducePosition(input: unknown): Promise<
  | { error: string }
  | {
      success: true;
      holdingId: string | null;
      quantity: number;
      purchasePrice: number;
      cashBalance: number;
      realizedPnl: number;
      transactionId: string;
    }
> {
  const parsed = reducePositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    if (isPreview) {
      return {
        success: true,
        holdingId: "preview",
        quantity: 0,
        purchasePrice: parsed.data.executionPrice,
        cashBalance: 0,
        realizedPnl: 0,
        transactionId: "preview",
      };
    }
    return { error: "Not authenticated." };
  }

  const holding = await getHoldingSnapshot(supabase, parsed.data.portfolioId, parsed.data.symbol);
  if (!holding) {
    return { error: POSITION_ERROR_MESSAGES.POSITION_NOT_FOUND };
  }

  const quantity = normalizeReduceQuantity(
    parsed.data.sizeMode,
    parsed.data.sizeValue,
    holding.quantity,
    parsed.data.executionPrice,
  );

  const result = await reducePositionAtomic(supabase, {
    portfolioId: parsed.data.portfolioId,
    symbol: parsed.data.symbol,
    quantity,
    executionPrice: parsed.data.executionPrice,
    transactionDate: parsed.data.transactionDate,
    recommendationEventId: parsed.data.recommendationEventId,
    recommendedAmount: parsed.data.recommendedAmount,
  });

  if (!result.success) {
    return { error: POSITION_ERROR_MESSAGES[result.errorCode] };
  }

  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "position-reduced" });
  revalidatePath("/portfolio");
  revalidatePath("/today");
  return {
    success: true,
    holdingId: result.holdingId,
    quantity: result.quantity,
    purchasePrice: result.purchasePrice,
    cashBalance: result.cashBalance,
    realizedPnl: result.realizedPnl,
    transactionId: result.transactionId,
  };
}

export async function closePosition(input: unknown): Promise<
  | { error: string }
  | {
      success: true;
      quantity: number;
      purchasePrice: number;
      cashBalance: number;
      realizedPnl: number;
      transactionId: string;
    }
> {
  const parsed = closePositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    if (isPreview) {
      return {
        success: true,
        quantity: 0,
        purchasePrice: parsed.data.executionPrice,
        cashBalance: 0,
        realizedPnl: 0,
        transactionId: "preview",
      };
    }
    return { error: "Not authenticated." };
  }

  const result = await closePositionAtomic(supabase, {
    portfolioId: parsed.data.portfolioId,
    symbol: parsed.data.symbol,
    executionPrice: parsed.data.executionPrice,
    transactionDate: parsed.data.transactionDate,
    recommendationEventId: parsed.data.recommendationEventId,
    recommendedAmount: parsed.data.recommendedAmount,
  });

  if (!result.success) {
    return { error: POSITION_ERROR_MESSAGES[result.errorCode] };
  }

  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "position-closed" });
  revalidatePath("/portfolio");
  revalidatePath("/today");
  return {
    success: true,
    quantity: result.quantity,
    purchasePrice: result.purchasePrice,
    cashBalance: result.cashBalance,
    realizedPnl: result.realizedPnl,
    transactionId: result.transactionId,
  };
}

/** Explicit data correction — cash unchanged, no realized P/L, recorded in position_corrections (never portfolio_transactions/History). */
export async function correctPosition(
  input: unknown,
): Promise<
  | { error: string }
  | { success: true; quantity: number; purchasePrice: number; correctionId: string }
> {
  const parsed = correctPositionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    if (isPreview) {
      return {
        success: true,
        quantity: parsed.data.quantity,
        purchasePrice: parsed.data.purchasePrice,
        correctionId: "preview",
      };
    }
    return { error: "Not authenticated." };
  }

  const result = await correctPositionAtomic(supabase, {
    portfolioId: parsed.data.portfolioId,
    symbol: parsed.data.symbol,
    quantity: parsed.data.quantity,
    purchasePrice: parsed.data.purchasePrice,
    openedAt: parsed.data.openedAt,
  });

  if (!result.success) {
    return { error: POSITION_ERROR_MESSAGES[result.errorCode] };
  }

  // A correction changes recorded facts about a holding (not cash) — still
  // material enough to warrant a fresh prepared Signal/Radar state.
  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "position-corrected" });
  revalidatePath("/portfolio");
  revalidatePath("/today");
  return {
    success: true,
    quantity: result.quantity,
    purchasePrice: result.purchasePrice,
    correctionId: result.correctionId,
  };
}

/** Portfolio Redesign V1 — shared "Money Settings" (Cash / Reserved cash) edit, used by the Portfolio page now and Settings later (same action, same form). Deployable cash is always returned derived, never separately editable. */
export async function updateMoneySettings(
  input: unknown,
): Promise<
  | { error: string }
  | { success: true; cashBalance: number; reservedCash: number; deployableCash: number }
> {
  const parsed = updateMoneySettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    if (isPreview) {
      const deployableCash = Math.max(parsed.data.cashBalance - parsed.data.reservedCash, 0);
      return {
        success: true,
        cashBalance: parsed.data.cashBalance,
        reservedCash: parsed.data.reservedCash,
        deployableCash,
      };
    }
    return { error: "Not authenticated." };
  }

  const result = await applyMoneySettingsUpdate(supabase, user.id, parsed.data);
  if (!result) {
    return { error: "Portfolio not found." };
  }

  revalidatePath("/portfolio");
  revalidatePath("/today");
  return { success: true, ...result };
}
