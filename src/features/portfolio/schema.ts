import { z } from "zod";

export const savePositionSchema = z.object({
  symbol: z.string().min(1),
  name: z.string().min(1),
  assetType: z.enum(["equity", "crypto", "commodity", "cash"]),
  quantity: z.coerce.number().positive(),
  purchasePrice: z.coerce.number().positive(),
  currentPrice: z.coerce.number().nonnegative(),
  currency: z.enum(["USD", "TRY"]),
});
export type SavePositionInput = z.infer<typeof savePositionSchema>;

export const removePositionSchema = z.object({
  symbol: z.string().min(1),
});
export type RemovePositionInput = z.infer<typeof removePositionSchema>;
