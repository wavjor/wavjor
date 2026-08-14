import { Progress } from "@/components/ui/progress";
import { ONBOARDING_TOTAL_STEPS } from "@/stores/onboarding-store";

const STEP_LABELS = [
  "Welcome",
  "Profile",
  "Goal",
  "Risk",
  "Horizon & activity",
  "Capital",
  "Loss & profit protection",
  "Interests",
  "Portfolio",
  "Watchlist",
  "Review",
  "Finish",
];

export function OnboardingProgress({ step }: { step: number }) {
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="text-muted-foreground flex items-center justify-between text-xs font-medium">
        <span>
          Step {step} of {ONBOARDING_TOTAL_STEPS}
        </span>
        <span>{STEP_LABELS[step - 1]}</span>
      </div>
      <Progress value={step} max={ONBOARDING_TOTAL_STEPS} />
    </div>
  );
}
