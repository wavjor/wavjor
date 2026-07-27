import { create } from "zustand";
import { computeSimulatedRebalance } from "@/lib/portfolio-metrics";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";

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
 * `editingSymbol` and `presetSymbol` are two distinct concepts even though
 * both drive "which asset is selected" in the modal: `editingSymbol` means
 * an existing holding is being edited (asset picker locked), `presetSymbol`
 * means a fresh add with the asset pre-chosen from the Explorer/Detail page
 * (asset picker stays open, since the user can still change their mind).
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
  isModalOpen: boolean;
  editingSymbol: string | null;
  presetSymbol: string | null;
  simulation: SimulationState;
  setHoldings: (holdings: PortfolioHolding[]) => void;
  setCashBalance: (cashBalance: number) => void;
  openAddModal: () => void;
  openAddModalForAsset: (symbol: string) => void;
  openEditModal: (symbol: string) => void;
  closeModal: () => void;
  saveHolding: (holding: PortfolioHolding) => void;
  removeHolding: (symbol: string) => void;
  startSimulation: (params: { label: string; relatedSymbol: string; trimPercent: number }) => void;
  applySimulation: () => void;
  resetSimulation: () => void;
};

export const usePortfolioStore = create<PortfolioStore>((set, get) => ({
  holdings: [],
  cashBalance: 0,
  isModalOpen: false,
  editingSymbol: null,
  presetSymbol: null,
  simulation: null,
  setHoldings: (holdings) => set({ holdings }),
  setCashBalance: (cashBalance) => set({ cashBalance }),
  openAddModal: () => set({ isModalOpen: true, editingSymbol: null, presetSymbol: null }),
  openAddModalForAsset: (symbol) =>
    set({ isModalOpen: true, editingSymbol: null, presetSymbol: symbol }),
  openEditModal: (symbol) => set({ isModalOpen: true, editingSymbol: symbol, presetSymbol: null }),
  closeModal: () => set({ isModalOpen: false, editingSymbol: null, presetSymbol: null }),
  saveHolding: (holding) =>
    set((state) => {
      const exists = state.holdings.some((existing) => existing.symbol === holding.symbol);
      return {
        holdings: exists
          ? state.holdings.map((existing) => (existing.symbol === holding.symbol ? holding : existing))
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
      state.simulation
        ? { holdings: state.simulation.simulatedHoldings, simulation: null }
        : {},
    ),
  resetSimulation: () => set({ simulation: null }),
}));
