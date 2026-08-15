# Portfolio Research Lab V1 — Phase 28 Report

## Scope

`getPortfolioResearchReport()` — the closest genuine "would following Wavjor's guidance have been favorable" question answerable from real data without a new migration. Joins Decision Memory (every `CONSIDER_BUYING`/`CONSIDER_ADDING` decision snapshot) to Outcome Memory (each symbol's most recent `RESOLVED` evaluation) by symbol — the only key available, since evaluations are cross-user/global and snapshots are per-user with no shared foreign key. `STAY_AWAY`/`CONSIDER_SELLING` deliberately excluded — a bearish call resolving "correct" answers a different question than "was this buy-worthy," so mixing them in would blur the report's meaning rather than sharpen it.

Reports: how many buy-family signals exist, how many matched to a real resolved outcome, and the favorable rate among those matches. Honest about coverage gaps — a signal with no matching evaluation yet simply isn't counted, never assumed favorable or unfavorable.

## Tests

+2 (`research-data.test.ts`): correct join/exclusion logic (non-buy actions excluded, unmatched signals excluded from the rate), honest-empty degrade.

## Status: PASS — see `/admin/research` for the shared gate report.
