import { z } from "zod";

/** YYYY-MM-DD only — every date field in this feature is date-only, never a timestamp (this phase's explicit "no time" rule). */
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

export const openPositionSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: z.string().min(1),
  name: z.string().min(1),
  assetType: z.enum(["equity", "crypto", "commodity", "cash"]),
  currency: z.enum(["USD", "TRY"]).default("USD"),
  /** "quantity": sizeValue is shares/units. "amount": sizeValue is a dollar amount, normalized to a quantity using executionPrice. */
  sizeMode: z.enum(["quantity", "amount"]),
  sizeValue: z.coerce.number().positive(),
  executionPrice: z.coerce.number().positive(),
  currentPrice: z.coerce.number().nonnegative().optional(),
  openedAt: dateOnly,
  recommendationEventId: z.string().min(1).optional(),
  recommendedAmount: z.coerce.number().positive().optional(),
});
export type OpenPositionInput = z.infer<typeof openPositionSchema>;

export const addToPositionSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: z.string().min(1),
  sizeMode: z.enum(["quantity", "amount"]),
  sizeValue: z.coerce.number().positive(),
  executionPrice: z.coerce.number().positive(),
  currentPrice: z.coerce.number().nonnegative().optional(),
  transactionDate: dateOnly,
  recommendationEventId: z.string().min(1).optional(),
  recommendedAmount: z.coerce.number().positive().optional(),
});
export type AddToPositionInput = z.infer<typeof addToPositionSchema>;

export const reducePositionSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: z.string().min(1),
  sizeMode: z.enum(["quantity", "amount", "percentage"]),
  sizeValue: z.coerce.number().positive(),
  executionPrice: z.coerce.number().positive(),
  transactionDate: dateOnly,
  recommendationEventId: z.string().min(1).optional(),
  recommendedAmount: z.coerce.number().positive().optional(),
});
export type ReducePositionInput = z.infer<typeof reducePositionSchema>;

export const closePositionSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: z.string().min(1),
  executionPrice: z.coerce.number().positive(),
  transactionDate: dateOnly,
  recommendationEventId: z.string().min(1).optional(),
  recommendedAmount: z.coerce.number().positive().optional(),
});
export type ClosePositionInput = z.infer<typeof closePositionSchema>;

export const correctPositionSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: z.string().min(1),
  quantity: z.coerce.number().nonnegative(),
  purchasePrice: z.coerce.number().nonnegative(),
  openedAt: dateOnly.optional(),
});
export type CorrectPositionInput = z.infer<typeof correctPositionSchema>;

/** Portfolio Redesign V1 — the shared "Money Settings" form (Portfolio page now, Settings later reuses the same schema/action). */
export const updateMoneySettingsSchema = z.object({
  portfolioId: z.string().uuid(),
  cashBalance: z.coerce.number().nonnegative(),
  reservedCash: z.coerce.number().nonnegative(),
});
export type UpdateMoneySettingsInput = z.infer<typeof updateMoneySettingsSchema>;
