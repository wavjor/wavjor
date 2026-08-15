# Research Experiment Framework V1 — Phase 24 Report

## Audit

A real experiment framework (comparing two decision policies/thresholds/variants against outcomes) needs a "variant" concept somewhere in the pipeline — currently there is exactly one production decision-guidance logic version running, with no tagging mechanism recording which variant produced which `DecisionSnapshot`/`OutcomeEvaluation`. There is nothing to compare yet.

## Why this wasn't built

Deciding WHAT to experiment on (a confidence threshold? a setup-quality boundary? an entirely different guidance rule?) is a product decision, not an engineering one — building a generic "variant" plumbing layer with no real variant defined yet would be speculative infrastructure, the kind of premature abstraction this codebase's own conventions explicitly avoid. **STOP_CONDITION: SUBJECTIVE_DESIGN_DECISION_REQUIRED.**

What IS already reusable once a real experiment is defined: Phase 25's `CalibrationReport`/`CalibrationSlice` machinery already computes hit-rate/sample-size/average-return for any dimension it's given a key for — comparing two variants' calibration slices side by side would be a small addition on top of that, not a new measurement engine. Phase 18's feature-flag rollout-percentage mechanism could serve as the bucketing primitive if the experiment is "does a new behavior perform better for X% of users." Both are pointed at, not duplicated.

## Status: DEFERRED — audited, no code changes; needs a product decision about what to actually experiment on.
