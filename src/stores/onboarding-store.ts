import { create } from "zustand";
import { persist } from "zustand/middleware";

// Onboarding Finalization V1 — consolidated from 12 steps down to the
// approved 5-step blueprint: Let's get to know you / Let's get to know your
// money / Add your portfolio / What do you want to track / You're all set
// (see `onboarding-wizard.tsx` for the exact mapping and
// WAVJOR-FINALIZATION-REPORT.md for the full old-step -> new-step audit).
// Every field the old 12 steps collected is still real and still editable
// via Settings > Investment Preferences — this consolidation only shortens
// the first-run funnel, it doesn't remove the underlying data model.
export const ONBOARDING_TOTAL_STEPS = 5;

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
