import { create } from "zustand";
import type { AlertRule } from "@/lib/mock-alerts-data";

/**
 * No `persist` middleware — real persistence now goes through Supabase
 * (`alert_rules`, via `features/alerts/actions.ts`), hydrated once per
 * session from `(app)/layout.tsx`, same pattern as `portfolio-store.ts`.
 * `addRule`/`toggleRule`/`removeRule`/`updateRule` stay local-only mutators;
 * the calling component persists first and only calls them on success.
 */
type AlertsStore = {
  rules: AlertRule[];
  setRules: (rules: AlertRule[]) => void;
  toggleRule: (id: string) => void;
  removeRule: (id: string) => void;
  addRule: (rule: AlertRule) => void;
  updateRule: (id: string, changes: Partial<AlertRule>) => void;
};

export const useAlertsStore = create<AlertsStore>((set) => ({
  rules: [],
  setRules: (rules) => set({ rules }),
  toggleRule: (id) =>
    set((state) => ({
      rules: state.rules.map((rule) =>
        rule.id === id ? { ...rule, enabled: !rule.enabled } : rule,
      ),
    })),
  removeRule: (id) => set((state) => ({ rules: state.rules.filter((rule) => rule.id !== id) })),
  addRule: (rule) => set((state) => ({ rules: [...state.rules, rule] })),
  updateRule: (id, changes) =>
    set((state) => ({
      rules: state.rules.map((rule) => (rule.id === id ? { ...rule, ...changes } : rule)),
    })),
}));
