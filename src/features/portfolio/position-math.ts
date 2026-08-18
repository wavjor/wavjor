import type { ExecutionRelation } from "@/features/portfolio/position-types";

/**
 * Money & Transaction Foundation V1/Portfolio Redesign V1 — pure position
 * math with zero I/O and no `server-only` import, so it's safe to import
 * from BOTH `features/portfolio/position-service.ts` (server) and client
 * components that need to preview a mutation's effect (e.g. "current avg ->
 * new avg", "deployable cash after this trade") before submitting, per this
 * phase's own rule that a preview must ultimately reflect a real server
 * result, never be computed from stale/invented client state. These
 * functions never invent a fact — they only derive a number from other
 * numbers the caller already has (a just-fetched server value, or a
 * server-confirmed mutation result).
 *
 * `position-service.ts` re-exports everything here for existing callers —
 * this file is the actual source of truth.
 */

export function normalizeOpenOrAddQuantity(
  sizeMode: "quantity" | "amount",
  sizeValue: number,
  executionPrice: number,
): number {
  if (sizeMode === "quantity") return sizeValue;
  return executionPrice > 0 ? sizeValue / executionPrice : 0;
}

export function normalizeReduceQuantity(
  sizeMode: "quantity" | "amount" | "percentage",
  sizeValue: number,
  heldQuantity: number,
  executionPrice: number,
): number {
  let quantity: number;
  if (sizeMode === "quantity") {
    quantity = sizeValue;
  } else if (sizeMode === "amount") {
    quantity = executionPrice > 0 ? sizeValue / executionPrice : 0;
  } else {
    quantity = heldQuantity * (sizeValue / 100);
  }
  return Math.min(Math.max(quantity, 0), heldQuantity);
}

export function computeDeployableCash(cashBalance: number, reservedCash: number | null): number {
  return Math.max(cashBalance - (reservedCash ?? 0), 0);
}

export function computeWeightedAverageCost(
  existingQuantity: number,
  existingAvgCost: number,
  addedQuantity: number,
  addedPrice: number,
): number {
  const newQuantity = existingQuantity + addedQuantity;
  if (newQuantity <= 0) return addedPrice;
  return (existingQuantity * existingAvgCost + addedQuantity * addedPrice) / newQuantity;
}

export function computeRealizedPnl(
  executionPrice: number,
  avgCost: number,
  soldQuantity: number,
): number {
  return (executionPrice - avgCost) * soldQuantity;
}

export function classifyExecutionRelation(
  recommendedAmount: number | null,
  executedGrossAmount: number,
): ExecutionRelation {
  if (recommendedAmount == null) return "UNRELATED";
  return executedGrossAmount >= recommendedAmount ? "FULL" : "PARTIAL";
}
