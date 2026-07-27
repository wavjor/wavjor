import { ArrowRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The Pro upsell — deliberately not its own card. Meant to sit inside
 * another surface's `CardFooter` (currently Portfolio Intelligence's) so it
 * reads as a quiet invitation woven into the workspace, not a boxed ad. No
 * subscription/billing logic, just the UI shell for a future phase to wire
 * up.
 */
export function UpgradeCtaCard() {
  return (
    <div className="flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center">
      <span className="bg-gold/10 text-gold inline-flex size-7 shrink-0 items-center justify-center rounded-full">
        <Sparkles className="size-3.5" aria-hidden="true" />
      </span>
      <p className="text-muted-foreground text-sm">
        <span className="text-foreground font-semibold">Unlock Wavjor Pro</span> — unlimited AI
        analysis, premium signals, and portfolio-wide intelligence.
      </p>
      <Button variant="link" disabled className="text-gold text-glow-gold h-auto gap-1 p-0 text-sm">
        Upgrade to Pro
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}
