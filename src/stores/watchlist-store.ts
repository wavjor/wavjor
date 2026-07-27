import { create } from "zustand";

/**
 * No `persist` middleware — real persistence now goes through Supabase
 * (`watchlist_items`, via `features/watchlist/actions.ts`), hydrated once
 * per session from `(app)/layout.tsx`, same pattern as `portfolio-store.ts`.
 * `addSymbol`/`removeSymbol` stay local-only mutators; the calling
 * component persists first and only calls them on success.
 */
type WatchlistStore = {
  symbols: string[];
  setSymbols: (symbols: string[]) => void;
  addSymbol: (symbol: string) => void;
  removeSymbol: (symbol: string) => void;
};

export const useWatchlistStore = create<WatchlistStore>((set) => ({
  symbols: [],
  setSymbols: (symbols) => set({ symbols }),
  addSymbol: (symbol) =>
    set((state) => ({
      symbols: state.symbols.includes(symbol) ? state.symbols : [...state.symbols, symbol],
    })),
  removeSymbol: (symbol) =>
    set((state) => ({ symbols: state.symbols.filter((existing) => existing !== symbol) })),
}));
