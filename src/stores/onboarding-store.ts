import { create } from "zustand";
import { persist } from "zustand/middleware";

// Personal Investment Profile V2 — grew from 6 to 12 steps: Welcome,
// Personal Preferences, Goal, Risk, Horizon & Activity, Capital, Loss &
// Profit Protection, Markets, Holdings, Watchlist, Review, Finish (see
// `onboarding-wizard.tsx` for the exact mapping). Each new screen asks 1-4
// quick-tap questions — kept to fewer, well-grouped screens per Phase 19
// rather than one screen per individual field.
export const ONBOARDING_TOTAL_STEPS = 12;

/**
 * Persists only the wizard's current step (localStorage, same pattern as
 * `ui-store.ts`) so a browser refresh mid-onboarding resumes on the right
 * step instead of restarting from Welcome. Per-step field values aren't
 * persisted here — each step writes straight to Supabase on Continue, and
 * the onboarding page re-fetches that saved state on every load to prefill
 * the form defaults, so a refresh only ever loses an unsubmitted keystroke,
 * never a completed step.
 */
type OnboardingStore = {
  step: number;
  setStep: (step: number) => void;
  reset: () => void;
};

export const useOnboardingStore = create<OnboardingStore>()(
  persist(
    (set) => ({
      step: 1,
      setStep: (step) => set({ step: Math.min(Math.max(step, 1), ONBOARDING_TOTAL_STEPS) }),
      reset: () => set({ step: 1 }),
    }),
    {
      name: "wavjor-onboarding",
    },
  ),
);
