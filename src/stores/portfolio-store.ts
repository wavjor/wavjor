import { create } from "zustand";
import { computeSimulatedRebalance } from "@/lib/portfolio-metrics";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";

export type PortfolioSummary = {
  id: string;
  name: string;
  description: string | null;
  cashBalance: number;
};

/**
 * Deliberately no `persist` middleware: real persistence now goes through
 * Supabase (`portfolios`/`portfolio_holdings`, via `features/portfolio/actions.ts`),
 * not localStorage. `holdings`/`cashBalance` start empty/zero — real values
 * (or the dev-preview mock, if genuinely no session exists — see
 * `lib/session.ts`) only ever come from `(app)/layout.tsx` hydrating on
 * first render (`setHoldings`/`setCashBalance`). Starting from the mock
 * holdings here would mean a real logged-in user briefly sees someone
 * else's fake portfolio before that hydration effect fires. `saveHolding`/
 * `removeHolding` stay local-only mutators; the calling component is
 * responsible for persisting first and only calling them on success.
 *
 * `portfolios`/`activePortfolioId`: a user can own more than one portfolio
 * (see `createPortfolio`); `holdings`/`cashBalance` above always describe
 * whichever one is currently active. Switching (`setActivePortfolio`) is a
 * client-only, session-scoped choice — it doesn't persist across a reload,
 * which always resumes on the user's oldest portfolio (the shell's default
 * hydration, same as before multi-portfolio existed).
 *
 * `editingSymbol` and `presetSymbol` are two distinct concepts even though
 * both drive "which asset is selected" in the modal: `editingSymbol` means
 * an existing holding is being edited (asset picker locked), `presetSymbol`
 * means a fresh add with the asset pre-chosen from the Explorer/Detail page
 * (asset picker stays open, since the user can still change their mind).
 * `sellingSymbol` drives the separate Sell dialog (partial/full sell of an
 * existing holding), independent from the Add/Edit modal above.
 *
 * `simulation` is a *hypothetical* holdings state (from the AI Analysis
 * page's "Simulate rebalance" flow) that never touches `holdings` until
 * `applySimulation` is called — no score delta is stored here on purpose,
 * every consumer computes real-vs-simulated impact live via
 * `computePortfolioMetrics`, so the UI can never show a number that Apply
 * wouldn't actually produce.
 */
type SimulationState = {
  label: string;
  simulatedHoldings: PortfolioHolding[];
} | null;

type PortfolioStore = {
  holdings: PortfolioHolding[];
  /** No add/edit flow for cash specifically — it's set once on hydration from `portfolios.cash_balance`. */
  cashBalance: number;
  portfolios: PortfolioSummary[];
  activePortfolioId: string | null;
  isSwitching: boolean;
  isModalOpen: boolean;
  editingSymbol: string | null;
  presetSymbol: string | null;
  sellingSymbol: string | null;
  /** Drives the "remove position" confirm dialog — separate from `sellingSymbol` since removing discards the position's cost-basis/history entirely, rather than reducing shares. */
  removingSymbol: string | null;
  simulation: SimulationState;
  setHoldings: (holdings: PortfolioHolding[]) => void;
  setCashBalance: (cashBalance: number) => void;
  setPortfolios: (portfolios: PortfolioSummary[]) => void;
  addPortfolio: (portfolio: PortfolioSummary) => void;
  setActivePortfolio: (id: string) => void;
  setIsSwitching: (value: boolean) => void;
  openAddModal: () => void;
  openAddModalForAsset: (symbol: string) => void;
  openEditModal: (symbol: string) => void;
  closeModal: () => void;
  openSellModal: (symbol: string) => void;
  closeSellModal: () => void;
  openRemoveConfirm: (symbol: string) => void;
  closeRemoveConfirm: () => void;
  saveHolding: (holding: PortfolioHolding) => void;
  removeHolding: (symbol: string) => void;
  startSimulation: (params: { label: string; relatedSymbol: string; trimPercent: number }) => void;
  applySimulation: () => void;
  resetSimulation: () => void;
};

export const usePortfolioStore = create<PortfolioStore>((set, get) => ({
  holdings: [],
  cashBalance: 0,
  portfolios: [],
  activePortfolioId: null,
  isSwitching: false,
  isModalOpen: false,
  editingSymbol: null,
  presetSymbol: null,
  sellingSymbol: null,
  removingSymbol: null,
  simulation: null,
  setHoldings: (holdings) => set({ holdings }),
  setCashBalance: (cashBalance) => set({ cashBalance }),
  setPortfolios: (portfolios) => set({ portfolios }),
  addPortfolio: (portfolio) => set((state) => ({ portfolios: [...state.portfolios, portfolio] })),
  setActivePortfolio: (id) => set({ activePortfolioId: id }),
  setIsSwitching: (value) => set({ isSwitching: value }),
  openAddModal: () => set({ isModalOpen: true, editingSymbol: null, presetSymbol: null }),
  openAddModalForAsset: (symbol) =>
    set({ isModalOpen: true, editingSymbol: null, presetSymbol: symbol }),
  openEditModal: (symbol) => set({ isModalOpen: true, editingSymbol: symbol, presetSymbol: null }),
  closeModal: () => set({ isModalOpen: false, editingSymbol: null, presetSymbol: null }),
  openSellModal: (symbol) => set({ sellingSymbol: symbol }),
  closeSellModal: () => set({ sellingSymbol: null }),
  openRemoveConfirm: (symbol) => set({ removingSymbol: symbol }),
  closeRemoveConfirm: () => set({ removingSymbol: null }),
  saveHolding: (holding) =>
    set((state) => {
      const exists = state.holdings.some((existing) => existing.symbol === holding.symbol);
      return {
        holdings: exists
          ? state.holdings.map((existing) =>
              existing.symbol === holding.symbol ? holding : existing,
            )
          : [...state.holdings, holding],
      };
    }),
  removeHolding: (symbol) =>
    set((state) => ({ holdings: state.holdings.filter((existing) => existing.symbol !== symbol) })),
  startSimulation: ({ label, relatedSymbol, trimPercent }) =>
    set({
      simulation: {
        label,
        simulatedHoldings: computeSimulatedRebalance(get().holdings, relatedSymbol, trimPercent),
      },
    }),
  applySimulation: () =>
    set((state) =>
      state.simulation ? { holdings: state.simulation.simulatedHoldings, simulation: null } : {},
    ),
  resetSimulation: () => set({ simulation: null }),
}));
