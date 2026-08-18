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
 * Portfolio Redesign V1 (Phase 2) split the old 3-flow Add/Edit/Sell/Remove
 * set into 5 flows matching the new ledger operations, each with its own
 * symbol slot so multiple triggers scattered across the app (Watchlist,
 * Asset Explorer, Asset Detail, Onboarding) can keep calling the same
 * store actions without knowing which modal ends up opening:
 * - `isModalOpen`/`presetSymbol` -> Open Position (brand-new symbol only).
 * - `addingToSymbol` -> Add to Position (existing holding).
 * - `reducingSymbol` -> Reduce Position (partial/full; a full reduce is
 *   recorded server-side as CLOSE, but the UI entry point is still "Reduce").
 * - `closingSymbol` -> Close Position (sell 100% in one step, no quantity input).
 * - `editingSymbol` -> Correct Position (explicit data correction, cash unaffected)
 *   — no longer opens the Open-Position modal like it used to.
 * `openAddModalForAsset` is "smart": if the symbol is already held it routes
 * to Add-to-Position instead of Open-Position, so existing call sites
 * (Watchlist/Asset Explorer "add to portfolio" buttons) don't need to know
 * which of the two operations actually applies.
 * `removingSymbol` (hard delete, no ledger effect) is untouched — still a
 * valid "I made a data-entry mistake, discard this row entirely" utility,
 * just no longer wired from the primary Positions quick-actions row.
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
  /** Real, ledger-backed `portfolios.cash_balance` — hydrated once from the server, then kept in sync directly from each mutation's own server-confirmed result (never invented/interpolated client-side). */
  cashBalance: number;
  /** `user_settings.portfolio_reserved_cash`, same hydration/update discipline as `cashBalance`. Deployable cash is always DERIVED from these two (see `position-math.ts`'s `computeDeployableCash`) — never its own stored field, even here. */
  reservedCash: number;
  portfolios: PortfolioSummary[];
  activePortfolioId: string | null;
  isSwitching: boolean;
  isModalOpen: boolean;
  presetSymbol: string | null;
  addingToSymbol: string | null;
  reducingSymbol: string | null;
  closingSymbol: string | null;
  editingSymbol: string | null;
  /** Drives the "remove position" confirm dialog — a hard delete, distinct from every ledger operation above. */
  removingSymbol: string | null;
  simulation: SimulationState;
  setHoldings: (holdings: PortfolioHolding[]) => void;
  setCashBalance: (cashBalance: number) => void;
  setReservedCash: (reservedCash: number) => void;
  setPortfolios: (portfolios: PortfolioSummary[]) => void;
  addPortfolio: (portfolio: PortfolioSummary) => void;
  setActivePortfolio: (id: string) => void;
  setIsSwitching: (value: boolean) => void;
  openAddModal: () => void;
  openAddModalForAsset: (symbol: string) => void;
  closeModal: () => void;
  openAddToPositionModal: (symbol: string) => void;
  closeAddToPositionModal: () => void;
  openReduceModal: (symbol: string) => void;
  closeReduceModal: () => void;
  openCloseModal: (symbol: string) => void;
  closeCloseModal: () => void;
  openEditModal: (symbol: string) => void;
  closeEditModal: () => void;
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
  reservedCash: 0,
  portfolios: [],
  activePortfolioId: null,
  isSwitching: false,
  isModalOpen: false,
  presetSymbol: null,
  addingToSymbol: null,
  reducingSymbol: null,
  closingSymbol: null,
  editingSymbol: null,
  removingSymbol: null,
  simulation: null,
  setHoldings: (holdings) => set({ holdings }),
  setCashBalance: (cashBalance) => set({ cashBalance }),
  setReservedCash: (reservedCash) => set({ reservedCash }),
  setPortfolios: (portfolios) => set({ portfolios }),
  addPortfolio: (portfolio) => set((state) => ({ portfolios: [...state.portfolios, portfolio] })),
  setActivePortfolio: (id) => set({ activePortfolioId: id }),
  setIsSwitching: (value) => set({ isSwitching: value }),
  openAddModal: () => set({ isModalOpen: true, presetSymbol: null }),
  openAddModalForAsset: (symbol) => {
    const alreadyHeld = get().holdings.some((holding) => holding.symbol === symbol);
    if (alreadyHeld) {
      set({ addingToSymbol: symbol });
    } else {
      set({ isModalOpen: true, presetSymbol: symbol });
    }
  },
  closeModal: () => set({ isModalOpen: false, presetSymbol: null }),
  openAddToPositionModal: (symbol) => set({ addingToSymbol: symbol }),
  closeAddToPositionModal: () => set({ addingToSymbol: null }),
  openReduceModal: (symbol) => set({ reducingSymbol: symbol }),
  closeReduceModal: () => set({ reducingSymbol: null }),
  openCloseModal: (symbol) => set({ closingSymbol: symbol }),
  closeCloseModal: () => set({ closingSymbol: null }),
  openEditModal: (symbol) => set({ editingSymbol: symbol }),
  closeEditModal: () => set({ editingSymbol: null }),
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
