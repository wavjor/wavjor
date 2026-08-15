# Controlled Learning V1 — Phase 29 Report

## Constraint

`outcome-evaluation/calibration.ts`'s own doc comment is explicit: the calibration report is "purely descriptive: never self-trains an LLM, never auto-tunes a production threshold, never silently modifies a live decision." Any "learning" this phase builds must respect that same boundary — surfacing an observation for a human to consider, never applying anything automatically.

## Delivered

`deriveLearningObservations(report: CalibrationReport)` — a pure function scanning every calibration slice (setup quality / cause classification / horizon) for a real, sample-size-gated pattern: a hit rate below 40% or above 75%, but ONLY when `sampleSize >= 5` (a slice with 2 evaluations resolving 0% isn't a real pattern, it's noise — the minimum sample size exists specifically to avoid manufacturing a false "learning" from too little data). Each observation is a plain-language sentence naming the slice, its sample size, and its hit rate — phrased as something worth reviewing, never as an instruction or an already-taken action. Wired into `/admin/research`'s "Controlled Learning" card.

Zero new state, zero write path — this function only reads the calibration report Phase 25 already produces and returns text.

## Tests

+3 (`research-data.test.ts`): flags a real underperforming slice, flags a real outperforming slice, never flags a slice below the sample-size floor.

## Status: PASS — see `/admin/research` for the shared gate report.
