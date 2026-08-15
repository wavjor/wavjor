import { Activity, AlertTriangle, Brain, Lightbulb, PieChart, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { formatCompactNumber, formatRelativeTime } from "@/lib/utils";
import { CreateExperimentFromObservationButton } from "@/components/admin/create-experiment-from-observation-button";
import type {
  DecisionMemoryStats,
  FailureAnalysisReport,
  LearningObservation,
  OutcomeMemoryStats,
  PerformanceScorecard,
  PortfolioResearchReport,
} from "@/features/admin/research-data";

function DecisionMemoryCard({ stats }: { stats: DecisionMemoryStats }) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Brain className="text-primary size-4 shrink-0" aria-hidden="true" />
          Decision Memory
        </CardTitle>
        <CardDescription>
          {stats.oldestObservedAt
            ? `Covers ${formatRelativeTime(stats.oldestObservedAt)} to ${formatRelativeTime(stats.newestObservedAt!)}.`
            : "No decision snapshots yet."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          <dt className="text-muted-foreground">Snapshots</dt>
          <dd className="text-right tabular-nums">{formatCompactNumber(stats.totalSnapshots)}</dd>
          <dt className="col-start-1 text-muted-foreground sm:col-start-auto">Transition events</dt>
          <dd className="text-right tabular-nums">{formatCompactNumber(stats.totalEvents)}</dd>
          <dt className="col-start-1 text-muted-foreground sm:col-start-auto">Users covered</dt>
          <dd className="text-right tabular-nums">{formatCompactNumber(stats.distinctUsers)}</dd>
          <dt className="col-start-1 text-muted-foreground sm:col-start-auto">Symbols covered</dt>
          <dd className="text-right tabular-nums">{formatCompactNumber(stats.distinctSymbols)}</dd>
        </dl>
        {Object.keys(stats.actionDistribution).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(stats.actionDistribution).map(([action, count]) => (
              <Badge key={action} variant="outline">
                {action}: {count}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function OutcomeMemoryCard({ stats }: { stats: OutcomeMemoryStats }) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Target className="text-primary size-4 shrink-0" aria-hidden="true" />
          Outcome Memory
        </CardTitle>
        <CardDescription>
          {stats.oldestEvaluatedAt
            ? `Covers ${formatRelativeTime(stats.oldestEvaluatedAt)} to ${formatRelativeTime(stats.newestEvaluatedAt!)}.`
            : "No outcome evaluations yet."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          <dt className="text-muted-foreground">Total</dt>
          <dd className="text-right tabular-nums">{formatCompactNumber(stats.totalEvaluations)}</dd>
          <dt className="col-start-1 text-muted-foreground sm:col-start-auto">Resolved</dt>
          <dd className="text-gain text-right tabular-nums">{formatCompactNumber(stats.resolved)}</dd>
          <dt className="col-start-1 text-muted-foreground sm:col-start-auto">Pending</dt>
          <dd className="text-right tabular-nums">{formatCompactNumber(stats.pending)}</dd>
          <dt className="col-start-1 text-muted-foreground sm:col-start-auto">Insufficient data</dt>
          <dd className="text-right tabular-nums">{formatCompactNumber(stats.insufficientData)}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}

function CalibrationCard({ scorecard }: { scorecard: PerformanceScorecard }) {
  const { overall, resolvedEvaluations, totalEvaluations } = scorecard.calibration;
  const hitRateDisplay =
    overall.hitRatePercent === null
      ? "—"
      : overall.isReliableSampleSize
        ? `${overall.hitRatePercent.toFixed(0)}%`
        : "Not enough data";
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="text-primary size-4 shrink-0" aria-hidden="true" />
          Calibration
        </CardTitle>
        <CardDescription>
          {resolvedEvaluations} of {totalEvaluations} evaluations resolved.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard label="Hit rate" value={hitRateDisplay} />
          <StatCard label="Correct" value={String(overall.correctCount)} />
          <StatCard label="Incorrect" value={String(overall.incorrectCount)} />
          <StatCard
            label="Avg realized return"
            value={
              overall.averageRealizedReturnPercent !== null
                ? `${overall.averageRealizedReturnPercent.toFixed(2)}%`
                : "—"
            }
          />
        </div>
        {overall.hitRateConfidenceInterval95Percent && (
          <p className="text-muted-foreground text-xs">
            95% confidence interval: {overall.hitRateConfidenceInterval95Percent[0].toFixed(0)}%–
            {overall.hitRateConfidenceInterval95Percent[1].toFixed(0)}%
            {!overall.isReliableSampleSize && " — wide, because the sample is still small"}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function FailureAnalysisCard({ report }: { report: FailureAnalysisReport }) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertTriangle className="text-loss size-4 shrink-0" aria-hidden="true" />
          Failure Analysis
        </CardTitle>
        <CardDescription>{report.totalIncorrect} resolved evaluations called the wrong direction.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {report.worstFailures.length === 0 ? (
          <p className="text-muted-foreground text-sm">No resolved failures yet.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {report.worstFailures.slice(0, 8).map((failure) => (
              <div
                key={failure.radarSituationId}
                className="border-border/40 flex items-center justify-between gap-2 border-b pb-1.5 text-sm last:border-b-0"
              >
                <span className="font-mono font-semibold">{failure.symbol}</span>
                <span className="text-muted-foreground text-xs">
                  expected {failure.expectedDirection} · {failure.horizon}
                </span>
                <span className="text-loss text-right tabular-nums">
                  {failure.realizedReturnPercent !== null ? `${failure.realizedReturnPercent.toFixed(2)}%` : "—"}
                </span>
              </div>
            ))}
          </div>
        )}
        {report.totalIncorrect > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(report.byFailureCategory)
              .filter(([, count]) => count > 0)
              .map(([category, count]) => (
                <Badge key={category} variant="signal">
                  {category}: {count}
                </Badge>
              ))}
          </div>
        )}
        {Object.keys(report.byCauseClassification).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(report.byCauseClassification).map(([cause, count]) => (
              <Badge key={cause} variant="outline">
                {cause}: {count}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PortfolioResearchCard({ report }: { report: PortfolioResearchReport }) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PieChart className="text-primary size-4 shrink-0" aria-hidden="true" />
          Portfolio Research
        </CardTitle>
        <CardDescription>
          Would following Wavjor&apos;s own buy-family decisions have been favorable?
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard label="Buy signals" value={String(report.buySignalCount)} />
          <StatCard label="Matched to an outcome" value={String(report.matchedToOutcome)} />
          <StatCard
            label="Favorable rate"
            value={report.favorableRatePercent !== null ? `${report.favorableRatePercent.toFixed(0)}%` : "—"}
          />
          <StatCard label="Unfavorable" value={String(report.unfavorableCount)} />
        </div>
        <p className="text-muted-foreground text-xs">
          {report.usersWithConflictingRecommendations} of {report.distinctUsersWithAnySignal} users with an active
          signal currently hold a buy-family AND a sell-family recommendation at once. Concentration,
          correlation, drawdown, and cash-utilization metrics need historical portfolio-value snapshots this
          app doesn&apos;t persist yet — not implemented, not fabricated.
        </p>
      </CardContent>
    </Card>
  );
}

function ControlledLearningCard({ observations }: { observations: LearningObservation[] }) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lightbulb className="text-gold size-4 shrink-0" aria-hidden="true" />
          Controlled Learning
        </CardTitle>
        <CardDescription>
          Plain-language observations from calibration data — for a human to review, never auto-applied.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {observations.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No slice has enough sample size yet to produce a real observation.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {observations.map((observation) => (
              <li
                key={`${observation.dimension}-${observation.sliceKey}`}
                className="flex items-start justify-between gap-3 text-sm leading-relaxed"
              >
                <span>{observation.message}</span>
                <CreateExperimentFromObservationButton
                  name={`${observation.dimension}: ${observation.sliceKey}`}
                  hypothesis={observation.message}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const CATEGORY_LABEL: Record<PerformanceScorecard["categories"][number]["category"], string> = {
  DATA_READINESS: "Data readiness",
  SYSTEM_HEALTH: "System health",
  DECISION_VOLUME: "Decision volume",
  OUTCOME_RESOLUTION: "Outcome resolution",
  CALIBRATION: "Calibration",
  ACCURACY: "Accuracy",
  RETURN_LIKE: "Return-like",
  DRAWDOWN_LIKE: "Drawdown-like",
  BENCHMARK_COMPARISON: "Benchmark comparison",
};

const STATUS_BADGE_VARIANT: Record<PerformanceScorecard["categories"][number]["status"], "profit" | "outline" | "loss"> = {
  MEASURED: "profit",
  NOT_ENOUGH_DATA: "outline",
  NOT_YET_MEASURABLE: "outline",
  NOT_IMPLEMENTED: "loss",
};

/**
 * Research Gap Closure (Pre-Phase-31 completion pass) — "distinguish DATA
 * READINESS / SYSTEM HEALTH / ... and never substitute zero for unknown."
 * Every category renders its real status badge; a non-MEASURED category
 * shows its honest note instead of a number.
 */
function PerformanceCategoriesCard({ categories }: { categories: PerformanceScorecard["categories"] }) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Performance validation — is this actually working?</CardTitle>
        <CardDescription>
          Every metric below is either a real, measured number or an honest admission of why it isn&apos;t
          measurable yet — never a zero standing in for unknown.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => (
            <div key={category.category} className="border-border/40 flex flex-col gap-1 rounded-lg border p-3">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-foreground/85 text-sm font-medium">{CATEGORY_LABEL[category.category]}</dt>
                <Badge variant={STATUS_BADGE_VARIANT[category.status]} className="text-[10px]">
                  {category.status.replace(/_/g, " ")}
                </Badge>
              </div>
              <dd className="text-sm">
                {category.value ?? <span className="text-muted-foreground text-xs">{category.note}</span>}
              </dd>
              {category.value && <p className="text-muted-foreground text-xs">{category.note}</p>}
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

export function ResearchLabPanels({
  decisionMemory,
  outcomeMemory,
  failureAnalysis,
  scorecard,
  portfolioResearch,
  learningObservations,
}: {
  decisionMemory: DecisionMemoryStats;
  outcomeMemory: OutcomeMemoryStats;
  failureAnalysis: FailureAnalysisReport;
  scorecard: PerformanceScorecard;
  portfolioResearch: PortfolioResearchReport;
  learningObservations: LearningObservation[];
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground text-sm">Background pipeline for this data:</span>
        <Badge variant={scorecard.pipelineHealthy ? "profit" : "loss"}>
          {scorecard.pipelineHealthy ? "Healthy" : "Stale or unknown"}
        </Badge>
      </div>
      <PerformanceCategoriesCard categories={scorecard.categories} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DecisionMemoryCard stats={decisionMemory} />
        <OutcomeMemoryCard stats={outcomeMemory} />
      </div>
      <CalibrationCard scorecard={scorecard} />
      <FailureAnalysisCard report={failureAnalysis} />
      <PortfolioResearchCard report={portfolioResearch} />
      <ControlledLearningCard observations={learningObservations} />
    </div>
  );
}
