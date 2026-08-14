# Full Portfolio Protection V1 — Report

Scope: Phase 5 of the autonomous core build. Goal: every owned position gets meaningful protection coverage even when no Radar event exists, without duplicating the existing scanner/engines.

## 5.1 Current coverage audit — the exact gap, traced end to end

Chain: `portfolio_holdings` → `background-orchestration` cadence tick → `cheap-watch.ts` (price-only) → gate (`stage-plan.ts`) → Fusion/Signal/Radar → Decision Tracking → DecisionSnapshot.

**Root finding**: the heavy stack (`INTELLIGENCE_FUSION`, `SIGNAL_EVALUATION`, `RADAR_EVALUATION`, `PERSIST_RESULTS` — the only stages that actually recompute/persist a `DecisionSnapshot`) is gated in `stage-plan.ts`'s `planStages()` behind `isHeavyWorkWarranted(changeClass)`, which is `true` only for `MEANINGFUL_CHANGE`/`URGENT_CHANGE` — i.e. a price move ≥2%/5% since the last check (`cheap-watch.ts`). The codebase already anticipated part of this gap (`UserEvaluationTriggerReason`'s `PERIODIC` — "Always-On Fix V1" — guarantees `CHEAP_WATCH` runs on a fixed cadence "so production can truthfully prove 'Wavjor checked'"), but its own doc comment is explicit that it "behaves EXACTLY like `CHANGE_DRIVEN` for gating purposes" — i.e. even the existing heartbeat only proves a price check happened, never that the *protective decision* was reconsidered. A flat-price position with deteriorating news/evidence/thesis can go stale indefinitely. This is precisely the phase's own framing: **Radar = attention, Portfolio Protection = coverage — they are not the same thing**, and until this phase nothing closed that gap.

Cadence itself is already market-session- and asset-class-aware (`cadence.ts`: 15min US-equity-open / 240min closed / 30min crypto / 720min macro) — 5.5 was already satisfied; the missing piece was purely the price-only gate.

## 5.2 Production holding inventory (controlled user `4f5b9b43-6bd1-4b7f-89ad-a2d0be944c15`)

Live `decision_snapshots` read (owned only):

| Symbol | Action | Thesis | Version | Last observed |
|---|---|---|---|---|
| AAPL | CONSIDER_SELLING | WEAK | 7 | 19:55 UTC |
| ONDS | CONSIDER_SELLING | WEAK | 45 | 20:35 UTC |
| INTC | HOLD | STRONG | 41 | 20:35 UTC |
| PATH | HOLD | WEAK | 35 | 20:35 UTC |
| SPCX | HOLD | STRONG | 45 | 20:35 UTC |
| TSLA | CONSIDER_SELLING | WEAK | 45 | 20:35 UTC |

Classification (against this phase's own freshness bound, 72h — see 5.4): **all 6 currently `FRESH_PROTECTED`** — this controlled account happens to be actively volatile (3 of 6 holdings mid-profit-protection), so the price gate alone has kept it fresh. AAPL is the one visible outlier — 40 minutes behind its siblings' last observation (version 7 vs. 35-45) despite carrying the same `CONSIDER_SELLING`/`WEAK` urgency as ONDS/TSLA — a real, concrete illustration of cadence drift between symbols even within one account, though not yet past the 72h bound. No symbol in this account is currently `STALE`/`NO_DECISION_LINEAGE`/`INSUFFICIENT_DATA` — expected, since a genuinely quiet, low-volatility account is needed to observe the gap in practice; this phase's value is the guarantee for when one occurs (a low-volatility, long-horizon holding, or a calmer market period), not a fix for an already-visibly-broken account.

## 5.3–5.4 Quiet position evaluation + freshness contract

**Implementation choice**: rather than building a second, parallel "quiet evaluator" engine (explicitly disallowed — "Do NOT duplicate entire scanner"), this phase adds a **second, independent trigger condition** to the exact same existing gate, mirroring how `BOOTSTRAP` already bypasses the price gate for context changes:

- New pure module `background-orchestration/protection-freshness.ts`: `evaluateProtectionFreshness()` — given each owned symbol's latest `DecisionSnapshot.observedAt`, flags it stale once its age reaches `PROTECTION_FRESHNESS_MAX_HOURS` (72h). This number is **not invented** — it deliberately reuses `priority.ts`'s existing `EVIDENCE_STALE_AT_HOURS` (already the engines' own "evidence is stale" bar, previously used only for scheduling priority). A holding with no `DecisionSnapshot` at all (`NO_DECISION_LINEAGE`) is treated as stale immediately, never silently skipped — new holdings are already covered separately by the existing `BOOTSTRAP` trigger every holding-add action fires, so this only needs to catch previously-evaluated positions that have since gone quiet too long.
- `stage-plan.ts`'s `planStages()` gains an additive `protectionStale?: boolean` param: `heavyWarranted = sharedChangeSettled || bootstrap || protectionStale || isHeavyWorkWarranted(changeClass)`. Zero behavior change when omitted (every pre-existing caller/test).
- `runner.ts` calls a new optional executor, `checkProtectionFreshness(job)`, **only** when the job is a real per-user `USER_EVALUATION` tick that isn't already heavy-warranted by price/bootstrap/shared-change — never a wasted read on a tick that was going to run heavy stages anyway.
- Production wiring (`persistence.ts`'s `checkProtectionFreshnessForProduction`): **one** bounded read — `decision_snapshots` for this user, filtered to `owned: true` — reusing the existing Decision Tracking repository. Deliberately does **not** re-load holdings via `loadPersonalSummaryInputForUser` (that path calls `getQuotes()`, which `ACQUIRE_CONTEXT` already called this same tick — avoided a redundant provider call). Fails closed to `{ stale: false }` on any error: an observability-only check must never fabricate heavy work or block/retry a job.

This means: when a quiet tick's cheap watch finds no price movement, but an owned position's last real decision is >72h old, the run now proceeds through the identical, unmodified Fusion → Signal → Radar → Decision Tracking → Smart Alerts pipeline it would have run on a real price move — same code, same continuity, same failure isolation, just a second reason to run it.

## 5.6–5.7 Thesis / evidence continuity

Unmodified — this phase changes *when* the existing pipeline runs, never *what* it computes. Thesis Lifecycle (`applyThesisLifecycle`) and Evidence Engine continuity are threaded exactly as they already are on any other heavy run; hysteresis is untouched.

## 5.8–5.9 Profit/loss protection, concentration

Unmodified — both are already inputs to the existing Human Action Engine / Decision Guidance policy layer that a protection-triggered run now reaches more reliably. This phase does not touch policy.

## 5.10 Heartbeat vs. material change

Already correctly separated by the existing Decision Tracking layer: a protection-triggered heavy run that concludes "nothing changed" produces zero material transitions (`decisionTrackingCounts.decisionMaterialTransitions`) and therefore zero Smart Alerts — no new code needed here; this phase's trigger is additive to a pipeline that already distinguishes a no-op recomputation from a real transition.

## 5.11 Protection freshness observability

Every `checkProtectionFreshness` outcome's reasons (`protection:stale-symbols=...` / `protection:all-owned-positions-fresh` / `protection:no-owned-decision-lineage-yet`) are pushed onto the run's existing `reasonCodes`, and a stale-triggered run's `SIGNAL_EVALUATION`/etc. stage results carry `reasonCode: "planned:protection-freshness-stale"` — both already persisted to `orchestration_runs` by the existing run-record mechanism. `OWNED_EXPECTED`/`OWNED_EVALUATED`/`FRESH`/`STALE` are answerable today via the same `decision_snapshots` read this phase's own executor performs (see 5.2's table, produced with exactly that read).

## 5.12–5.13 Decision Tracking / Smart Alert integration

Reused verbatim — no parallel persistence, no new store. A protection-triggered run flows through the exact same `runDecisionTracking`/`runSmartAlerts` calls in `user-pipeline.ts` that a price-triggered run already used.

## 5.14 Failure isolation

Unmodified and already correct: `checkProtectionFreshness` itself is wrapped in try/catch at the call site (degrades to not-stale, never blocks the job), and the heavy pipeline it may warrant already evaluates the whole portfolio in one pass with the frozen engines' own existing per-symbol failure isolation.

## Tests

17 new: `protection-freshness.test.ts` (10 — bound edges, no-lineage, mixed fresh/stale, unparseable inputs, case-insensitivity), `stage-plan.test.ts` (+3 — protectionStale gates heavy work, is backward-compatible when absent, never overrides a real meaningful-change reason code), `runner.test.ts` (+4 — stale coverage warrants heavy work, fresh coverage stays skipped, a real price change never wastes a freshness read, a missing executor is zero-behavior-change).

## Safety

```
CORE_POLICY_CHANGED: NO — Human Action Engine, Decision Guidance, Thesis Lifecycle, Evidence Engine: zero diffs. Only background-orchestration's own scheduling gate gained a second trigger condition.
MIGRATION: NO — reuses the existing decision_snapshots table/repository.
NEW_PROVIDER_CALLS: 0 — deliberately avoided re-loading holdings via the quote-fetching path; the new check is a single existing-repository read.
NEW_LLM_CALLS: 0
NEW_CRON: NO — reuses the existing per-tick USER_EVALUATION scheduling; no new schedule was added.
```

## Known remaining gaps

- The 72h freshness bound is a documented default (mirrors `EVIDENCE_STALE_AT_HOURS`), not final production tuning — consistent with `cadence.ts`'s own "NOT final production tuning" framing for its constants.
- Live observation of a genuinely stale-triggered run was not possible this session: the controlled account's holdings are all currently within the freshness bound (see 5.2) — the mechanism is unit/integration-tested against the real `planStages`/`runner` code paths, but has not yet fired naturally in production because this specific account hasn't gone quiet long enough. It will trigger automatically the first time it's needed.
- 5.9's concentration wiring into *protection specifically* (beyond the existing policy-layer usage) was not extended — concentration already reaches Decision Guidance on every run this phase causes to happen more often; no dedicated protection-side concentration escalation was added, matching the instruction not to silently remap concentration into a stronger action than existing policy already provides.
