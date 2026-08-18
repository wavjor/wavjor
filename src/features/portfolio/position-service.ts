import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type {
  CorrectResult,
  OpenOrAddResult,
  PortfolioCashContext,
  PositionOperationErrorCode,
  ReduceOrCloseResult,
} from "@/features/portfolio/position-types";
import { computeDeployableCash } from "@/features/portfolio/position-math";

export {
  classifyExecutionRelation,
  computeDeployableCash,
  computeRealizedPnl,
  computeWeightedAverageCost,
  normalizeOpenOrAddQuantity,
  normalizeReduceQuantity,
} from "@/features/portfolio/position-math";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Money & Transaction Foundation V1 — service layer for the real,
 * ledger-backed position operations. Pure math (normalization, weighted
 * average cost, realized P/L, deployable-cash derivation, execution-relation
 * classification) lives here as plain functions so it's independently unit
 * tested without a live Postgres instance (this environment has no local
 * Supabase/Docker) — the five `security definer` Postgres functions in
 * `20260819000000_position_transaction_ledger_v1.sql` are the actual
 * atomicity/authority boundary and re-check every constraint below
 * independently; nothing here should be read as "the real check," only as
 * the caller-side pre-validation + amount/quantity normalization Phase 2's
 * UI needs for previews.
 */

// ---------------------------------------------------------------------------
// Read helpers
// ---------------------------------------------------------------------------

/** Ledger-derived cash context for one portfolio. Returns null if the portfolio doesn't exist or isn't owned by the caller's session. */
export async function getPortfolioCashContext(
  supabase: SupabaseServerClient,
  userId: string,
  portfolioId: string,
): Promise<PortfolioCashContext | null> {
  const { data: portfolio } = await supabase
    .from("portfolios")
    .select("cash_balance")
    .eq("id", portfolioId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!portfolio) return null;

  const { data: settings } = await supabase
    .from("user_settings")
    .select("portfolio_reserved_cash")
    .eq("user_id", userId)
    .maybeSingle();

  const cashBalance = Number(portfolio.cash_balance);
  const reservedCash =
    settings?.portfolio_reserved_cash != null ? Number(settings.portfolio_reserved_cash) : null;

  return {
    cashBalance,
    reservedCash: reservedCash ?? 0,
    deployableCash: computeDeployableCash(cashBalance, reservedCash),
  };
}

/**
 * Portfolio Redesign V1 (Phase 2) — Money Settings' direct edit of
 * `portfolios.cash_balance` / `user_settings.portfolio_reserved_cash`. NOT
 * an atomic RPC like the five position operations: this is an explicit
 * user-entered "here is my real cash/reserve" correction (analogous in
 * spirit to `correct_position` for holdings), not a trade — there is no
 * "cash must only move via a transaction" invariant at stake between these
 * two plain column writes, so a real Postgres function isn't warranted. A
 * partial failure (e.g. the second write fails) is safely re-submittable by
 * the user, unlike a half-applied trade. Two plain updates, RLS-scoped to
 * the caller exactly like every other direct `portfolios`/`user_settings`
 * write in this codebase (see `features/portfolio/actions.ts`'s
 * `setupPortfolio`). Returns null if the portfolio isn't found/owned.
 */
export async function applyMoneySettingsUpdate(
  supabase: SupabaseServerClient,
  userId: string,
  input: { portfolioId: string; cashBalance: number; reservedCash: number },
): Promise<PortfolioCashContext | null> {
  const { data: portfolio, error: portfolioError } = await supabase
    .from("portfolios")
    .update({ cash_balance: input.cashBalance })
    .eq("id", input.portfolioId)
    .eq("user_id", userId)
    .select("cash_balance")
    .maybeSingle();

  if (portfolioError || !portfolio) return null;

  const { error: settingsError } = await supabase
    .from("user_settings")
    .upsert(
      { user_id: userId, portfolio_reserved_cash: input.reservedCash },
      { onConflict: "user_id" },
    );

  if (settingsError) return null;

  const cashBalance = Number(portfolio.cash_balance);
  return {
    cashBalance,
    reservedCash: input.reservedCash,
    deployableCash: computeDeployableCash(cashBalance, input.reservedCash),
  };
}

/** Current holding snapshot for one (portfolio, symbol) — used to normalize REDUCE's amount/percentage inputs against what's actually held before calling the atomic RPC. */
export async function getHoldingSnapshot(
  supabase: SupabaseServerClient,
  portfolioId: string,
  symbol: string,
): Promise<{ id: string; quantity: number; purchasePrice: number } | null> {
  const { data } = await supabase
    .from("portfolio_holdings")
    .select("id, quantity, purchase_price")
    .eq("portfolio_id", portfolioId)
    .eq("symbol", symbol)
    .maybeSingle();

  if (!data) return null;
  return {
    id: data.id,
    quantity: Number(data.quantity),
    purchasePrice: Number(data.purchase_price),
  };
}

// ---------------------------------------------------------------------------
// Atomic RPC callers
// ---------------------------------------------------------------------------

function toOpenOrAddResult(row: {
  success: boolean;
  error_code: string | null;
  holding_id: string | null;
  quantity: number | null;
  purchase_price: number | null;
  cash_balance: number | null;
  transaction_id: string | null;
}): OpenOrAddResult {
  if (!row.success || !row.holding_id || !row.transaction_id) {
    return {
      success: false,
      errorCode: (row.error_code ?? "PORTFOLIO_NOT_FOUND") as PositionOperationErrorCode,
    };
  }
  return {
    success: true,
    holdingId: row.holding_id,
    quantity: Number(row.quantity),
    purchasePrice: Number(row.purchase_price),
    cashBalance: Number(row.cash_balance),
    transactionId: row.transaction_id,
  };
}

export async function openPositionAtomic(
  supabase: SupabaseServerClient,
  input: {
    portfolioId: string;
    symbol: string;
    name: string;
    assetType: "equity" | "crypto" | "commodity" | "cash";
    quantity: number;
    executionPrice: number;
    openedAt: string;
    currency: "USD" | "TRY";
    currentPrice?: number;
    recommendationEventId?: string;
    recommendedAmount?: number;
  },
): Promise<OpenOrAddResult> {
  const { data, error } = await supabase.rpc("open_position", {
    p_portfolio_id: input.portfolioId,
    p_symbol: input.symbol,
    p_name: input.name,
    p_asset_type: input.assetType,
    p_quantity: input.quantity,
    p_execution_price: input.executionPrice,
    p_opened_at: input.openedAt,
    p_currency: input.currency,
    p_current_price: input.currentPrice ?? null,
    p_recommendation_event_id: input.recommendationEventId ?? null,
    p_recommended_amount: input.recommendedAmount ?? null,
  });

  if (error || !data || data.length === 0) {
    return { success: false, errorCode: "PORTFOLIO_NOT_FOUND" };
  }
  return toOpenOrAddResult(data[0]);
}

export async function addToPositionAtomic(
  supabase: SupabaseServerClient,
  input: {
    portfolioId: string;
    symbol: string;
    quantity: number;
    executionPrice: number;
    transactionDate: string;
    currentPrice?: number;
    recommendationEventId?: string;
    recommendedAmount?: number;
  },
): Promise<OpenOrAddResult> {
  const { data, error } = await supabase.rpc("add_to_position", {
    p_portfolio_id: input.portfolioId,
    p_symbol: input.symbol,
    p_quantity: input.quantity,
    p_execution_price: input.executionPrice,
    p_transaction_date: input.transactionDate,
    p_current_price: input.currentPrice ?? null,
    p_recommendation_event_id: input.recommendationEventId ?? null,
    p_recommended_amount: input.recommendedAmount ?? null,
  });

  if (error || !data || data.length === 0) {
    return { success: false, errorCode: "PORTFOLIO_NOT_FOUND" };
  }
  return toOpenOrAddResult(data[0]);
}

function toReduceOrCloseResult(row: {
  success: boolean;
  error_code: string | null;
  holding_id: string | null;
  quantity: number | null;
  purchase_price: number | null;
  cash_balance: number | null;
  realized_pnl: number | null;
  transaction_id: string | null;
}): ReduceOrCloseResult {
  if (!row.success || !row.transaction_id) {
    return {
      success: false,
      errorCode: (row.error_code ?? "PORTFOLIO_NOT_FOUND") as PositionOperationErrorCode,
    };
  }
  return {
    success: true,
    holdingId: row.holding_id,
    quantity: Number(row.quantity),
    purchasePrice: Number(row.purchase_price),
    cashBalance: Number(row.cash_balance),
    realizedPnl: Number(row.realized_pnl),
    transactionId: row.transaction_id,
  };
}

export async function reducePositionAtomic(
  supabase: SupabaseServerClient,
  input: {
    portfolioId: string;
    symbol: string;
    quantity: number;
    executionPrice: number;
    transactionDate: string;
    recommendationEventId?: string;
    recommendedAmount?: number;
  },
): Promise<ReduceOrCloseResult> {
  const { data, error } = await supabase.rpc("reduce_position", {
    p_portfolio_id: input.portfolioId,
    p_symbol: input.symbol,
    p_quantity: input.quantity,
    p_execution_price: input.executionPrice,
    p_transaction_date: input.transactionDate,
    p_recommendation_event_id: input.recommendationEventId ?? null,
    p_recommended_amount: input.recommendedAmount ?? null,
  });

  if (error || !data || data.length === 0) {
    return { success: false, errorCode: "PORTFOLIO_NOT_FOUND" };
  }
  return toReduceOrCloseResult(data[0]);
}

export async function closePositionAtomic(
  supabase: SupabaseServerClient,
  input: {
    portfolioId: string;
    symbol: string;
    executionPrice: number;
    transactionDate: string;
    recommendationEventId?: string;
    recommendedAmount?: number;
  },
): Promise<ReduceOrCloseResult> {
  const { data, error } = await supabase.rpc("close_position", {
    p_portfolio_id: input.portfolioId,
    p_symbol: input.symbol,
    p_execution_price: input.executionPrice,
    p_transaction_date: input.transactionDate,
    p_recommendation_event_id: input.recommendationEventId ?? null,
    p_recommended_amount: input.recommendedAmount ?? null,
  });

  if (error || !data || data.length === 0) {
    return { success: false, errorCode: "PORTFOLIO_NOT_FOUND" };
  }
  return toReduceOrCloseResult(data[0]);
}

export async function correctPositionAtomic(
  supabase: SupabaseServerClient,
  input: {
    portfolioId: string;
    symbol: string;
    quantity: number;
    purchasePrice: number;
    openedAt?: string;
  },
): Promise<CorrectResult> {
  const { data, error } = await supabase.rpc("correct_position", {
    p_portfolio_id: input.portfolioId,
    p_symbol: input.symbol,
    p_quantity: input.quantity,
    p_purchase_price: input.purchasePrice,
    p_opened_at: input.openedAt ?? null,
  });

  if (error || !data || data.length === 0) {
    return { success: false, errorCode: "PORTFOLIO_NOT_FOUND" };
  }

  const row = data[0];
  if (!row.success || !row.holding_id || !row.correction_id) {
    return {
      success: false,
      errorCode: (row.error_code ?? "PORTFOLIO_NOT_FOUND") as PositionOperationErrorCode,
    };
  }
  return {
    success: true,
    holdingId: row.holding_id,
    quantity: Number(row.quantity),
    purchasePrice: Number(row.purchase_price),
    correctionId: row.correction_id,
  };
}
