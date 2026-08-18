import { create } from "zustand";
import { persist } from "zustand/middleware";

const MAX_RECENTLY_VIEWED = 10;

/** Assets V1 (Phase 6A) — most-recent-first list of symbols the user has opened an Asset Detail page for. Client-only/localStorage, same `persist` pattern as `ui-store.ts` — no server round-trip, no new backend concept. */
type RecentlyViewedStore = {
  symbols: string[];
  addSymbol: (symbol: string) => void;
};

export const useRecentlyViewedStore = create<RecentlyViewedStore>()(
  persist(
    (set) => ({
      symbols: [],
      addSymbol: (symbol) =>
        set((state) => ({
          symbols: [symbol, ...state.symbols.filter((existing) => existing !== symbol)].slice(
            0,
            MAX_RECENTLY_VIEWED,
          ),
        })),
    }),
    { name: "wavjor-recently-viewed" },
  ),
);
