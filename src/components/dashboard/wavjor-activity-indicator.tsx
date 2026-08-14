import { cn, formatRelativeTime } from "@/lib/utils";
import type { WavjorActivityStatus } from "@/features/always-on-status/types";

/**
 * Always-On Fix V1 Phase 10/11/25 — the ONE global "is Wavjor actually
 * checking on me" indicator, replacing the four duplicated per-section
 * freshness labels this whole task exists to fix. Deliberately a single
 * inline line, not a card/panel/widget — Phase 25 is explicit that this
 * task adds infrastructure plus a tiny status presentation, nothing more.
 * Never says "LIVE" (Wavjor is scheduled/always-on, not a streaming
 * terminal) and never animates when anything other than genuinely
 * `ACTIVE` — a DELAYED/STALE/UNAVAILABLE state must read as calm
 * information, not an alarm.
 */

const STATE_DOT_CLASS: Record<WavjorActivityStatus["state"], string> = {
  ACTIVE: "bg-intelligence",
  DELAYED: "bg-amber-500",
  STALE: "bg-loss",
  UNAVAILABLE: "bg-muted-foreground/40",
};

export function WavjorActivityIndicator({
  status,
  className,
}: {
  status: WavjorActivityStatus;
  className?: string;
}) {
  const timeText = status.lastCheckedAt
    ? status.state === "ACTIVE"
      ? `Checked ${formatRelativeTime(status.lastCheckedAt)}`
      : `Last successful check ${formatRelativeTime(status.lastCheckedAt)}`
    : null;

  return (
    <div className={cn("text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium", className)}>
      <span className="relative flex size-1.5 shrink-0 items-center justify-center">
        {status.state === "ACTIVE" && (
          <span
            className="bg-intelligence/50 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
            aria-hidden="true"
          />
        )}
        <span className={cn("relative inline-flex size-1.5 rounded-full", STATE_DOT_CLASS[status.state])} />
      </span>
      <span>
        {status.label}
        {timeText ? ` · ${timeText}` : ""}
      </span>
    </div>
  );
}
