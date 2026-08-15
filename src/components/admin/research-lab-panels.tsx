import { Activity, AlertTriangle, Brain, Lightbulb, PieChart, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { formatCompactNumber, formatRelativeTime } from "@/lib/utils";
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
      <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard
          label="Hit rate"
          value={overall.hitRatePercent !== null ? `${overall.hitRatePercent.toFixed(0)}%` : "—"}
        />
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
      <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Buy signals" value={String(report.buySignalCount)} />
        <StatCard label="Matched to an outcome" value={String(report.matchedToOutcome)} />
        <StatCard
          label="Favorable rate"
          value={report.favorableRatePercent !== null ? `${report.favorableRatePercent.toFixed(0)}%` : "—"}
        />
        <StatCard label="Unfavorable" value={String(report.unfavorableCount)} />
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
              <li key={`${observation.dimension}-${observation.sliceKey}`} className="text-sm leading-relaxed">
                {observation.message}
              </li>
            ))}
          </ul>
        )}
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
