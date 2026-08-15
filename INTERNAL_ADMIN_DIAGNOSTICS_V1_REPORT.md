# Internal Admin / Diagnostics V1 — Phase 15 Report

## Audit finding

The admin panel already had solid user/traffic/FMP-quota/system-health visibility (`admin/data.ts`, `TrafficAnalyticsCard`, `SystemHealthCard`) — but **zero visibility into the background orchestration pipeline itself**: the pg_cron -> pg_net -> `/api/internal/orchestration/run` chain that drives Signal Engine, Radar Engine, and Smart Alerts for every user, entirely autonomously. If that cron job silently stopped firing or started erroring, nobody would know without directly querying `orchestration_jobs`/`orchestration_runs` in production — exactly the kind of gap this phase exists to close.

## Delivered

- `features/admin/orchestration-diagnostics.ts` — `getOrchestrationDiagnostics()`: last completed run time, 24h succeeded/failed/skipped counts, current job backlog (pending/running), and the 10 most recent failures with their reason code/classification. Read-only, service-role, same bounded-read and honest-degrade discipline as every other repository query in this codebase (a query failure returns the all-zero/empty shape, never a fabricated "healthy").
- `components/admin/pipeline-diagnostics-card.tsx` — `PipelineDiagnosticsCard`, mirroring `SystemHealthCard`'s style. Flags the pipeline "Stale" when the last run is older than 30 minutes (the periodic tick's own cadence is far shorter), so a silently-stopped cron job is visually obvious at a glance rather than requiring anyone to know to go check.
- Wired into `/admin` (existing Overview page — no new route/nav needed) as a new "Diagnostics" section.

## Tests

+3 (`orchestration-diagnostics.test.ts`): full summarization (24h windowing correctly excludes older runs, failures captured with reason/classification), no-run-history degrade, and query-failure degrade (never throws).

## Gates

- `tsc --noEmit`: clean.
- `eslint`: 0 new errors/warnings (12 pre-existing, unrelated files).
- `vitest run`: 3413/3413 passed.
- `next build`: succeeds, all 33 routes generated.

## Status: PASS
