import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { resolveSession } from "@/lib/session";
import { formatCurrency } from "@/lib/utils";
import { classifyExecutionRelation } from "@/features/portfolio/position-math";
import type { PortfolioTransaction } from "@/features/portfolio/position-types";
import type { HumanAction } from "@/features/human-action-engine/types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Today Experience V1 (Phase 5) / History (Phase 6B) — the one read into
 * the real `portfolio_transactions` ledger both surfaces need. Ordered most
 * recent first (`transaction_date` desc, `created_at` desc as a same-day
 * tiebreaker). Returns `[]` on any read failure or when the table doesn't
 * exist yet (this codebase's usual degrade-to-empty discipline for a
 * migration not yet applied to the linked project) — never throws.
 */
export async function getRecentPortfolioTransactions(
  supabase: SupabaseServerClient,
  userId: string,
  limit = 5,
): Promise<PortfolioTransaction[]> {
  try {
    const { data, error } = await supabase
      .from("portfolio_transactions")
      .select("*")
      .eq("user_id", userId)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error || !data) return [];

    return data.map((row) => ({
      id: row.id,
      portfolioId: row.portfolio_id,
      holdingId: row.holding_id,
      symbol: row.symbol,
      kind: row.kind,
      quantity: Number(row.quantity),
      executionPrice: Number(row.execution_price),
      grossAmount: Number(row.gross_amount),
      transactionDate: row.transaction_date,
      realizedPnl: row.realized_pnl != null ? Number(row.realized_pnl) : null,
      recommendationEventId: row.recommendation_event_id,
      recommendedAmount: row.recommended_amount != null ? Number(row.recommended_amount) : null,
      createdAt: row.created_at,
    }));
  } catch (error) {
    console.error(
      "[portfolio/transactions-service] loading recent transactions failed — degrading to empty",
      error,
    );
    return [];
  }
}

/** Self-resolving wrapper — same session discipline as `getRadarTrackingData()`/`getPortfolioPageData()`. Dev-preview and session-less requests both degrade to `[]`. */
export async function getRecentPortfolioTransactionsForUser(
  limit = 5,
): Promise<PortfolioTransaction[]> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user || isPreview) return [];
  return getRecentPortfolioTransactions(supabase, user.id, limit);
}

export type TransactionSourceLabel =
  "Wavjor recommendation applied" | "Wavjor recommendation partially applied" | "Your own trade";

/**
 * "Why" a transaction happened — real only, never claims a Wavjor link that
 * doesn't exist. Explicit `recommendedAmount` (set only when a transaction
 * genuinely originated from a recommendation that carried a real dollar
 * target) always wins and can distinguish FULL vs PARTIAL; this is the ONLY
 * path allowed to show a recommended/executed amount comparison.
 */
export function describeTransactionSource(transaction: {
  recommendedAmount: number | null;
  grossAmount: number;
}): TransactionSourceLabel {
  if (transaction.recommendedAmount == null) return "Your own trade";
  const relation = classifyExecutionRelation(
    transaction.recommendedAmount,
    transaction.grossAmount,
  );
  return relation === "FULL"
    ? "Wavjor recommendation applied"
    : "Wavjor recommendation partially applied";
}

/**
 * Recommendation -> Execution Attribution — the transaction-list-facing
 * resolver. `matchedRecommendationAction` is `null` unless
 * `attributeTransactionsForUser()` (`decision-tracking/execution-attribution-
 * service.ts`) safely identified a compatible, recent Wavjor recommendation
 * for this exact transaction with NO explicit `recommendedAmount` involved.
 * That action-only match can only ever read as "applied" — never "partially
 * applied," since there is no real target amount to compare against
 * (fabricating a full/partial distinction without one is exactly what this
 * pass forbids). An explicit `recommendedAmount` always takes priority and
 * keeps the existing FULL/PARTIAL behavior unchanged.
 */
export function describeTransactionSourceWithAttribution(
  transaction: { recommendedAmount: number | null; grossAmount: number },
  matchedRecommendationAction: HumanAction | null,
): TransactionSourceLabel {
  if (transaction.recommendedAmount != null) return describeTransactionSource(transaction);
  if (matchedRecommendationAction != null) return "Wavjor recommendation applied";
  return "Your own trade";
}

/** History V1 (Phase 6B) — the one real "what did you do" sentence, built only from the transaction's own `kind`/`grossAmount`. */
export function describeTransactionAction(transaction: {
  kind: PortfolioTransaction["kind"];
  grossAmount: number;
}): string {
  const amount = formatCurrency(transaction.grossAmount);
  switch (transaction.kind) {
    case "BUY":
      return `You opened a new position — bought ${amount} worth.`;
    case "ADD":
      return `You added ${amount} worth to this position.`;
    case "REDUCE":
      return `You reduced this position, selling ${amount} worth.`;
    case "CLOSE":
      return `You closed this position, selling ${amount} worth.`;
  }
}
