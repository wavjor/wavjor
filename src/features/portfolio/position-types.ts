/**
 * Money & Transaction Foundation V1 — domain types for the real,
 * ledger-backed position operations (openPosition/addToPosition/
 * reducePosition/closePosition/correctPosition). Mirrors
 * `supabase/migrations/20260819000000_position_transaction_ledger_v1.sql`.
 *
 * Deliberately separate from `features/deployable-capital/types.ts` — that
 * contract is the untouched, user-entered Cash / Deployable Capital V1
 * input to Human Action Engine. `PortfolioCashContext` below is a distinct,
 * ledger-derived figure for the new Portfolio/Money-Settings/History
 * surfaces this phase lays schema+service groundwork for.
 */

export type PortfolioTransactionKind = "BUY" | "ADD" | "REDUCE" | "CLOSE";

export type PortfolioTransaction = {
  id: string;
  portfolioId: string;
  holdingId: string | null;
  symbol: string;
  kind: PortfolioTransactionKind;
  quantity: number;
  executionPrice: number;
  grossAmount: number;
  transactionDate: string;
  realizedPnl: number | null;
  recommendationEventId: string | null;
  recommendedAmount: number | null;
  createdAt: string;
};

export type PositionCorrection = {
  id: string;
  portfolioId: string;
  holdingId: string | null;
  symbol: string;
  previousQuantity: number;
  previousPurchasePrice: number;
  previousOpenedAt: string | null;
  correctedQuantity: number;
  correctedPurchasePrice: number;
  correctedOpenedAt: string | null;
  createdAt: string;
};

/**
 * How an executed transaction relates to a Wavjor recommendation.
 * "UNRELATED" covers both "no recommendation was linked" (a normal
 * independent user execution) and is never assigned by inference — only set
 * when a `recommendedAmount` was explicitly supplied at write time.
 */
export type ExecutionRelation = "FULL" | "PARTIAL" | "UNRELATED";

export type PositionOperationErrorCode =
  | "PORTFOLIO_NOT_FOUND"
  | "POSITION_ALREADY_EXISTS"
  | "POSITION_NOT_FOUND"
  | "INSUFFICIENT_DEPLOYABLE_CASH"
  | "EXCEEDS_HELD_QUANTITY";

export type OpenOrAddResult =
  | {
      success: true;
      holdingId: string;
      quantity: number;
      purchasePrice: number;
      cashBalance: number;
      transactionId: string;
    }
  | { success: false; errorCode: PositionOperationErrorCode };

export type ReduceOrCloseResult =
  | {
      success: true;
      /** null when the reduction fully liquidated the position (recorded as CLOSE). */
      holdingId: string | null;
      quantity: number;
      purchasePrice: number;
      cashBalance: number;
      realizedPnl: number;
      transactionId: string;
    }
  | { success: false; errorCode: PositionOperationErrorCode };

export type CorrectResult =
  | {
      success: true;
      holdingId: string;
      quantity: number;
      purchasePrice: number;
      correctionId: string;
    }
  | { success: false; errorCode: PositionOperationErrorCode };

/** Ledger-derived cash context for one portfolio — distinct from `DeployableCapitalContext`. */
export type PortfolioCashContext = {
  cashBalance: number;
  reservedCash: number;
  deployableCash: number;
};
