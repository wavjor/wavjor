import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { cn, formatRelativeTime } from "@/lib/utils";
import { resolveWhileYouWereAwayDisplayState } from "@/features/background-intelligence/presentation";
import { WhileYouWereAwayAcknowledge } from "@/components/dashboard/while-you-were-away-ack";
import type {
  BackgroundIntelligenceAttentionClass,
  BackgroundIntelligenceConfidenceLabel,
  BackgroundIntelligenceItem,
  BackgroundMonitoringCoverage,
  BackgroundMonitoringStatus,
  CoverageState,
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

/** "How confident is Wavjor?" — deterministic, already-computed on the item; this is display copy only, no new computation. */
const CONFIDENCE_LABEL_TEXT: Record<BackgroundIntelligenceConfidenceLabel, string> = {
  HIGH: "High confidence",
  MODERATE: "Moderate confidence",
  LOW: "Low confidence",
  INSUFFICIENT: "Not yet enough evidence to be confident",
};

/** Product-language coverage rows, in a fixed display order — never a raw provider name/HTTP status, per Phase 5. */
const COVERAGE_ROWS: { key: keyof BackgroundMonitoringCoverage; label: string }[] = [
  { key: "marketData", label: "Market data" },
  { key: "fundamentals", label: "Fundamentals" },
  { key: "newsEvents", label: "News & events" },
];

const COVERAGE_STATE_TEXT: Record<CoverageState, string> = {
  AVAILABLE: "Available",
  LIMITED: "Limited",
  UNAVAILABLE: "Unavailable",
  NOT_APPLICABLE: "Not applicable",
};

type WhileYouWereAwayProps = {
  items: BackgroundIntelligenceItem[];
  monitoringStatus: BackgroundMonitoringStatus;
  className?: string;
};

/**
 * Restrained "proof of work" — supporting evidence that Wavjor actually
 * ran, never the hero (Phase 6: findings always come first). Only rendered
 * when real background history exists; `NOT_APPLICABLE` coverage rows are
 * omitted entirely rather than shown as a clutter row for something that
 * was never attempted.
 */
function MonitoringProof({ monitoringStatus }: { monitoringStatus: BackgroundMonitoringStatus }) {
  const visibleCoverageRows = COVERAGE_ROWS.filter(
    ({ key }) => monitoringStatus.coverage[key] !== "NOT_APPLICABLE",
  );

  return (
    <div className="border-border/40 flex flex-col gap-2 border-t pt-4 text-xs">
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>Monitoring active</span>
        {monitoringStatus.lastCheckedAt && (
          <span>Last checked {formatRelativeTime(monitoringStatus.lastCheckedAt)}</span>
        )}
        {monitoringStatus.monitoredAssetCount > 0 && (
          <span>
            {monitoringStatus.monitoredAssetCount} asset
            {monitoringStatus.monitoredAssetCount === 1 ? "" : "s"} monitored
          </span>
        )}
      </div>
      {visibleCoverageRows.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {visibleCoverageRows.map(({ key, label }) => (
            <span key={key} className="text-muted-foreground/80">
              {label}{" "}
              <span
                className={cn(monitoringStatus.coverage[key] === "LIMITED" && "text-foreground/70")}
              >
                {COVERAGE_STATE_TEXT[monitoringStatus.coverage[key]]}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * "While You Were Away" — server-rendered from already-computed props
 * (`getBackgroundIntelligenceAction()`, called once in `page.tsx`), never
 * its own client fetch and never a second Intelligence Engine run. Reads
 * `signal_states`/`radar_situations` history purely through the
 * `BackgroundIntelligenceItem`/`BackgroundMonitoringStatus` presentation
 * models — no raw engine rows reach this component.
 *
 * Five honest states (Trust & Activity UX) — see
 * `resolveWhileYouWereAwayDisplayState`'s doc comment. Unlike the previous
 * design, `unavailable`/`never-run` are now SHOWN, not hidden: silently
 * showing nothing when monitoring failed or hasn't started is itself a
 * trust gap. Findings, when present, always come first — the monitoring
 * summary is supporting proof underneath them, never the headline.
 *
 * The `list` state also mounts `WhileYouWereAwayAcknowledge` — a tiny
 * client-side island that fires the explicit "these were actually
 * rendered" acknowledgement once the browser paints them, so this
 * component itself can stay a Server Component (see that file's own doc
 * comment for why a server read alone must never self-acknowledge).
 */
export function WhileYouWereAway({ items, monitoringStatus, className }: WhileYouWereAwayProps) {
  const displayState = resolveWhileYouWereAwayDisplayState({
    monitoringStatus,
    itemCount: items.length,
  });

  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
        While You Were Away
      </p>

      {displayState === "unavailable" && (
        <p className="text-foreground/80 text-sm">
          Wavjor couldn&apos;t complete its latest monitoring cycle. It will keep trying
          automatically — check back shortly.
        </p>
      )}

      {displayState === "starting" && (
        <p className="text-foreground/80 text-sm">
          Wavjor is starting to monitor your portfolio and watchlist. Check back soon for updates.
        </p>
      )}

      {displayState === "calm" && (
        <p className="text-foreground/80 text-sm">
          Wavjor checked your portfolio and markets while you were away. Nothing needs your
          attention right now.
        </p>
      )}

      {displayState === "calm-partial" && (
        <div className="flex flex-col gap-1.5">
          <p className="text-foreground/80 text-sm">
            Wavjor kept monitoring while you were away. No important changes were detected from the
            available data.
          </p>
          <p className="text-muted-foreground/80 text-xs">
            {COVERAGE_ROWS.filter(({ key }) => monitoringStatus.coverage[key] === "LIMITED")
              .map(({ label }) => `${label} coverage is currently limited.`)
              .join(" ")}
          </p>
        </div>
      )}

      {displayState === "list" && (
        <div className="border-border/40 flex flex-col divide-y divide-[var(--border)]/40 border-t">
          <WhileYouWereAwayAcknowledge items={items} />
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
              <p className="text-muted-foreground/70 text-xs">
                {CONFIDENCE_LABEL_TEXT[item.confidenceLabel]}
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

      {(displayState === "list" || displayState === "calm" || displayState === "calm-partial") && (
        <MonitoringProof monitoringStatus={monitoringStatus} />
      )}
    </section>
  );
}
