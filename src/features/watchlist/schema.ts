import { z } from "zod";

export const watchlistSymbolSchema = z.object({
  symbol: z.string().min(1),
});
export type WatchlistSymbolInput = z.infer<typeof watchlistSymbolSchema>;
