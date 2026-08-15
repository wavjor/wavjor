import { cn } from "@/lib/utils";

/**
 * Final Design Implementation Pass — "72% · High", per the design spec's
 * explicit "do not use large confidence gauges everywhere, do not visually
 * imply precision beyond the underlying data" instruction. Takes the real
 * `confidencePercent`/`confidenceLabel` a `HumanActionPresentation` already
 * computed — never re-derives a score.
 */
export function ConfidenceLabel({
  percent,
  label,
  className,
}: {
  percent: number;
  /** e.g. "Low confidence"/"Moderate confidence"/"High confidence" — the " confidence" suffix is trimmed for the compact form. */
  label: string;
  className?: string;
}) {
  const band = label.replace(/\s*confidence$/i, "");
  return (
    <span className={cn("text-muted-foreground text-xs", className)}>
      <span className="text-foreground/85 font-medium tabular-nums">{percent}%</span> · {band}
    </span>
  );
}
