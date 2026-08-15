# Decision Memory V1 — Phase 21 Report

## Audit finding

`decision-tracking`'s `decision_snapshots`/`decision_events` tables already ARE the decision memory layer — already accumulating real production data (verified directly: 27 snapshots, 17 events at time of writing) via the existing per-user repository (`listSnapshotsForUser`, `listRecentEvents`). No new memory engine was needed. The real gap: zero visibility into it anywhere — not even for staff.

## Delivered

`features/admin/research-data.ts`'s `getDecisionMemoryStats()` — cross-user aggregate (total snapshots, transition events, distinct users/symbols covered, action distribution, oldest/newest observed timestamp), wired into the new `/admin/research` "Research Lab" hub (shared across Phases 21/22/23/25/26/30 — see that page's own doc comment for why one hub instead of six separate pages).

## Tests

+2 (`research-data.test.ts`): aggregation correctness, honest-empty degrade on query failure.

## Status: PASS — see `/admin/research` for the shared gate report (typecheck/lint/test/build all passed for the combined Phase 21/22/23/25/26/30 delivery).
