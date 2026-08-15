# Performance Validation Engine V1 — Phase 30 Report

## Scope

`getPerformanceScorecard()` (`features/admin/research-data.ts`) — the one top-level "is Wavjor's guidance actually working" view, composing three already-independently-real report functions rather than computing anything new itself: the calibration report (Phase 25), Decision/Outcome Memory coverage (Phases 21/22), and the background pipeline health check (Phase 15's `getOrchestrationDiagnostics()`). `pipelineHealthy` reuses the same "last run within 30 minutes" staleness rule Phase 15's `PipelineDiagnosticsCard` already established, rather than inventing a second threshold.

Deliberately zero new business logic: this function's only job is composition, so "validation" always reflects the same real numbers a reader would get by visiting Decision Memory / Outcome Memory / Calibration individually — never a separately-computed, potentially-diverging summary.

Wired into `/admin/research` as the pipeline-health badge at the top of the page (the scorecard's other fields are the same Decision Memory / Outcome Memory / Calibration cards already described in those phases' own reports).

## Tests

+2 (`research-data.test.ts`): healthy when the last run is recent, unhealthy when stale/missing.

## Status: PASS — see `/admin/research` for the shared gate report (typecheck/lint/test(3431/3431)/build all passed for the combined Phase 21/22/23/25/26/30 delivery).
