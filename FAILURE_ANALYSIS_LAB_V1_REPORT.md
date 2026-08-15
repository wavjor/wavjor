# Failure Analysis Lab V1 — Phase 26 Report

## Scope

`getFailureAnalysis()` (`features/admin/research-data.ts`) — every `RESOLVED`+`INCORRECT` outcome evaluation, ranked by the magnitude of the realized move against the expected direction (the calls that weren't just wrong, but wrong by the most), plus counts grouped by cause classification and setup-quality band so a real pattern (e.g. "EARNINGS-classified calls fail disproportionately") is visible without manually cross-referencing evaluations one at a time. A `null` cause/quality is grouped under the literal `"none"` key rather than dropped, so every real failure is always accounted for in the totals.

Wired into `/admin/research`'s Failure Analysis card: top failures list (symbol, expected direction, horizon, realized return) plus the cause-classification breakdown badges.

## Tests

+1 (`research-data.test.ts`): correct ranking by magnitude, correct grouping (including the "none" bucket), `PENDING`/`CORRECT` evaluations excluded.

## Status: PASS — see `/admin/research` for the shared gate report.
