# Calibration Lab V1 — Phase 25 Report

## Audit finding

`outcome-evaluation/service.ts`'s `getCalibrationReport()` — a full MEASURE → AGGREGATE → REPORT pipeline (overall hit rate, average realized return, slices by setup quality / cause classification / horizon) — already existed, complete and tested, from Market Intelligence V2 Phase 10. Its own doc comment is explicit that it's "purely descriptive: never self-trains an LLM, never auto-tunes a production threshold, never silently modifies a live decision." It had zero callers anywhere in the app.

## Delivered

`/admin/research`'s Calibration card is the first-ever caller of `getCalibrationReport()` — hit rate, correct/incorrect counts, average realized return, resolved-vs-total coverage. No new calibration logic was written; this phase is entirely "wire the existing report to a screen."

## Status: PASS — see `/admin/research` for the shared gate report.
