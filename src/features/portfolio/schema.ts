import { z } from "zod";

export const savePositionSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: z.string().min(1),
  name: z.string().min(1),
  assetType: z.enum(["equity", "crypto", "commodity", "cash"]),
  quantity: z.coerce.number().positive(),
  purchasePrice: z.coerce.number().positive(),
  currentPrice: z.coerce.number().nonnegative(),
  currency: z.enum(["USD", "TRY"]),
  /** "buy" merges with an existing holding for the same symbol (weighted-average cost); "edit" overwrites the row outright (the user is correcting a mistake, not adding shares). */
  mode: z.enum(["buy", "edit"]),
  /** Personal Investment Profile V2 Phase 16 — true when `purchasePrice` is a neutral (live-quote) placeholder because the user said they don't know their real average cost, never a real cost basis. */
  costBasisEstimated: z.boolean().optional().default(false),
  /** Onboarding Finalization V1 — date only (no time), matching `portfolio_holdings.opened_at`. Optional: only the onboarding "existing position" import currently sets this; every other `savePosition` caller omits it and leaves the column untouched (never overwritten to null on an edit). */
  openedAt: z.string().optional(),
});
export type SavePositionInput = z.infer<typeof savePositionSchema>;

export const removePositionSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: z.string().min(1),
});
export type RemovePositionInput = z.infer<typeof removePositionSchema>;

export const sellPositionSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: z.string().min(1),
  quantity: z.coerce.number().positive(),
});
export type SellPositionInput = z.infer<typeof sellPositionSchema>;

export const setupPortfolioSchema = z.object({
  name: z.string().min(1, "Enter a portfolio name.").max(100),
});
export type SetupPortfolioInput = z.infer<typeof setupPortfolioSchema>;

export const createPortfolioSchema = z.object({
  name: z.string().min(1, "Enter a portfolio name.").max(100),
  description: z.string().max(500).optional(),
});
export type CreatePortfolioInput = z.infer<typeof createPortfolioSchema>;
