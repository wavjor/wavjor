import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";

export function WelcomeStep({ onContinue }: { onContinue: () => void }) {
  return (
    <OnboardingStepShell
      title="Welcome to Wavjor"
      description="Your command center for markets, portfolios, and smart alerts."
      footer={
        <Button type="button" onClick={onContinue} className="ml-auto">
          Continue
        </Button>
      }
    >
      <p className="text-muted-foreground text-sm leading-relaxed">
        Wavjor brings live market data, a portfolio tracker, watchlists, and AI-assisted signals
        into one focused workspace. This quick setup takes about a minute and tailors your dashboard
        to how you invest.
      </p>
    </OnboardingStepShell>
  );
}
