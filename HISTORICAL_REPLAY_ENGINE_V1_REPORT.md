# Historical Replay Engine V1 — Phase 23 Report

## Scope

A "replay" of every outcome evaluation ever recorded for one symbol, in the order it happened — `getSymbolReplayTimeline(symbol)` (`features/admin/research-data.ts`), a plain chronological query over `outcome_evaluations` filtered by symbol. Wired into `/admin/research`'s `SymbolReplayPanel`: a GET-form search (`?symbol=`, same server-rendered round-trip pattern as every other admin search in this app) showing each evaluation's anchor date, expected direction/horizon, realized return, status, and a link to the asset page.

Deliberately NOT a simulation/backtest engine (running a *hypothetical* policy against historical data) — that's closer to Phase 24's Experiment Framework territory, and would need a defined policy-variant concept this codebase doesn't have yet. This phase is real historical playback of what Wavjor actually evaluated and what actually happened, nothing hypothetical.

## Tests

+1 (`research-data.test.ts`): returns the right symbol's evaluation payloads.

## Status: PASS — see `/admin/research` for the shared gate report.
