import "server-only";
import { getDecisionTrackingRepository } from "@/features/decision-tracking/persistence";
import { resolveExecutionAttribution } from "@/features/decision-tracking/execution-attribution";
import type { DecisionTransition } from "@/features/decision-tracking/types";
import type { HumanAction } from "@/features/human-action-engine/types";
import type { PortfolioTransaction } from "@/features/portfolio/position-types";

/**
 * Recommendation -> Execution Attribution — the one batched read this needs.
 * ONE `listRecentEvents` call per UNIQUE symbol among the transactions being
 * displayed (never per-transaction, no N+1 — same discipline as
 * `radar-tracking/service.ts`). Best-effort: any read failure degrades every
 * transaction to unattributed (`null`), matching this codebase's existing
 * "a decision-tracking read failure never breaks the page it's rendering
 * inside" convention (`dashboard-query.ts`).
 */
export async function attributeTransactionsForUser(
  userId: string,
  transactions: PortfolioTransaction[],
): Promise<Map<string, HumanAction | null>> {
  const result = new Map<string, HumanAction | null>();
  const uniqueSymbols = Array.from(new Set(transactions.map((transaction) => transaction.symbol)));
  if (uniqueSymbols.length === 0) return result;

  const transitionsBySymbol = new Map<string, DecisionTransition[]>();

  try {
    const repository = await getDecisionTrackingRepository();
    await Promise.all(
      uniqueSymbols.map(async (symbol) => {
        const transitions = await repository.listRecentEvents(userId, { symbol });
        transitionsBySymbol.set(symbol, transitions);
      }),
    );
  } catch (error) {
    console.error(
      "[decision-tracking/execution-attribution-service] loading transition history failed — degrading every transaction to unattributed",
      error,
    );
    for (const transaction of transactions) result.set(transaction.id, null);
    return result;
  }

  for (const transaction of transactions) {
    const transitionsAscending = transitionsBySymbol.get(transaction.symbol) ?? [];
    result.set(
      transaction.id,
      resolveExecutionAttribution({
        transactionKind: transaction.kind,
        transactionAt: transaction.transactionDate,
        transitionsAscending,
      }),
    );
  }

  return result;
}
