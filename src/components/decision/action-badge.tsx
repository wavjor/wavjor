import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { HumanActionTone } from "@/features/human-action-engine/presentation";

/**
 * Final Design Implementation Pass — the ONE place a Human Action renders as
 * a compact pill, reused by Today, Opportunities, Portfolio, Activity, and
 * the Decision Drawer, so an action's color/weight can never drift between
 * surfaces. Deliberately takes `label`/`tone` (not the raw enum) — every
 * caller already has a `HumanActionPresentation` with both computed.
 */
const TONE_BADGE_CLASS: Record<HumanActionTone, string> = {
  positive: "bg-action-buy/15 text-action-buy",
  negative: "bg-action-sell/15 text-action-sell",
  caution: "bg-action-wait/15 text-action-wait",
  neutral: "bg-action-hold/15 text-action-hold",
};

export function ActionBadge({
  label,
  tone,
  className,
}: {
  label: string;
  tone: HumanActionTone;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn("border-transparent font-semibold", TONE_BADGE_CLASS[tone], className)}>
      {label}
    </Badge>
  );
}
