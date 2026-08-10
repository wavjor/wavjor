import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  BackgroundIntelligenceAttentionClass,
  BackgroundIntelligenceItem,
} from "@/features/background-intelligence/types";
import type { VariantProps } from "class-variance-authority";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const ATTENTION_BADGE_VARIANT: Record<BackgroundIntelligenceAttentionClass, BadgeVariant> = {
  CRITICAL: "destructive",
  ATTENTION: "loss",
  NOTABLE: "signal",
  WATCHING: "outline",
  BACKGROUND_ONLY: "outline",
};

const ATTENTION_LABEL: Record<BackgroundIntelligenceAttentionClass, string> = {
  CRITICAL: "Needs attention",
  ATTENTION: "Worth a look",
  NOTABLE: "Notable",
  WATCHING: "Watching",
  BACKGROUND_ONLY: "Background",
};

type WhileYouWereAwayProps = {
  items: BackgroundIntelligenceItem[];
  /** `false` only when Wavjor's background system has never evaluated this user yet — distinct from "evaluated and found nothing." */
  hasAnyBackgroundHistory: boolean;
  /** `true` only when the underlying read itself failed — never render an alarm or a false "all clear" for a transient outage; stay silent instead. */
  unavailable: boolean;
  className?: string;
};

/**
 * "While You Were Away" — server-rendered from already-computed props
 * (`getBackgroundIntelligenceAction()`, called once in `page.tsx`), never
 * its own client fetch and never a second Intelligence Engine run. Reads
 * `signal_states`/`radar_situations` history purely through the
 * `BackgroundIntelligenceItem` presentation model — no raw engine rows
 * reach this component.
 *
 * Three honest states, per Phase 10/11: unavailable or no background
 * history yet both render nothing (never an alarm, never manufactured
 * "getting started" filler); real history with zero notable items renders
 * a short calm confirmation — Wavjor was watching and nothing needed
 * attention, which is a genuinely good outcome, not an empty one.
 */
export function WhileYouWereAway({
  items,
  hasAnyBackgroundHistory,
  unavailable,
  className,
}: WhileYouWereAwayProps) {
  if (unavailable || !hasAnyBackgroundHistory) return null;

  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
        While You Were Away
      </p>

      {items.length === 0 ? (
        <p className="text-foreground/80 text-sm">
          Nothing needed your attention — Wavjor kept watching and everything looks steady.
        </p>
      ) : (
        <div className="border-border/40 flex flex-col divide-y divide-[var(--border)]/40 border-t">
          {items.map((item, index) => (
            <div
              key={item.id}
              style={{ animationDelay: `${index * 70}ms` }}
              className="animate-in fade-in flex flex-col gap-2 py-4 duration-500"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-foreground text-sm font-semibold">{item.title}</span>
                <Badge variant={ATTENTION_BADGE_VARIANT[item.attentionClass]} className="shrink-0">
                  {ATTENTION_LABEL[item.attentionClass]}
                </Badge>
              </div>
              <p className="text-muted-foreground max-w-lg text-sm leading-relaxed">
                {item.whyItMatters}
              </p>
              {item.trustCaveat && (
                <p className="text-muted-foreground/70 text-xs italic">{item.trustCaveat}</p>
              )}
              {item.href && (
                <Link
                  href={item.href}
                  className="text-intelligence mt-1 inline-flex items-center gap-1.5 text-sm font-semibold"
                >
                  View details
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
