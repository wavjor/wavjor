import { beforeEach, describe, expect, it } from "vitest";
import { ONBOARDING_TOTAL_STEPS, useOnboardingStore } from "@/stores/onboarding-store";

describe("useOnboardingStore", () => {
  beforeEach(() => {
    useOnboardingStore.setState({ step: 1 });
  });

  it("is exactly 5 steps — the approved onboarding blueprint", () => {
    expect(ONBOARDING_TOTAL_STEPS).toBe(5);
  });

  it("moves forward and backward between steps", () => {
    const { setStep } = useOnboardingStore.getState();
    setStep(3);
    expect(useOnboardingStore.getState().step).toBe(3);
    setStep(2);
    expect(useOnboardingStore.getState().step).toBe(2);
  });

  it("clamps below the first step to 1", () => {
    useOnboardingStore.getState().setStep(0);
    expect(useOnboardingStore.getState().step).toBe(1);
    useOnboardingStore.getState().setStep(-5);
    expect(useOnboardingStore.getState().step).toBe(1);
  });

  it("clamps beyond the last step to ONBOARDING_TOTAL_STEPS", () => {
    useOnboardingStore.getState().setStep(999);
    expect(useOnboardingStore.getState().step).toBe(ONBOARDING_TOTAL_STEPS);
  });

  it("reset returns to step 1", () => {
    const { setStep, reset } = useOnboardingStore.getState();
    setStep(4);
    reset();
    expect(useOnboardingStore.getState().step).toBe(1);
  });
});
