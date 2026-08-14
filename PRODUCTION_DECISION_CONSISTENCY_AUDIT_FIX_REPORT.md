# Production Decision Consistency Audit + Fix — Report

```
DECISION_CONSISTENCY_FIX_COMPLETE: YES
```

## Root cause

**Two structurally different computation paths for the "current action" of the same symbol.** Every surface ultimately calls `buildHumanActionDecision()`, but only `decision-tracking/service.ts` (which produces the persisted `DecisionSnapshot` Dashboard Today and Smart Alerts read) ever threaded a real `previous`/`previousThesisHealth` into it. `background-intelligence/service.ts` (Radar card, While You Were Away, and — transitively, since it just renders whatever it's given — the Intelligence Drawer) and `opportunities/service.ts` (Opportunities feed) both called `buildHumanActionDecisionFromRadarSituation()` fresh, on every request, always with `previous: null`. Since `stability.ts`'s hysteresis (`applyStability`) is a no-op whenever `previous` is `null`, these two paths always showed the engine's raw, unstabilized policy output — which can legitimately differ from the persisted, hysteresis-held action for the exact same `RadarSituationRecord`, same instant, same user.

A second, compounding factor confirmed directly against production data: Radar persists many `radar_situations` rows per symbol (one per detected event — TSLA alone had 10+ rows), several genuinely empty/stale (`is_held: null`, `setupQuality: null`). Which row a fresh recompute uses was not guaranteed to be the same row Decision Tracking used, in the worst case flipping `isHeld` and producing a structurally-impossible-for-owned `WAIT`.

```
ROOT_CAUSE: Live-recompute paths (Opportunities/Radar/Drawer) never threaded `previous`/hysteresis into the Human Action Engine, unlike Decision Tracking's own run — the same RadarSituationRecord could legitimately yield a different action on the two paths. Compounded by multiple radar_situations rows existing per symbol.
PERSISTED_DECISION_SNAPSHOT_CORRECT: YES — the persisted truth was correct in every case traced; the divergence was entirely a presentation/sourcing bug (Case A from Phase 30), never a Human Action policy bug.
```

## Phase 1 — Production data trace (before any code change)

Queried production (`tirgsclrmsississkhbtso`) directly for the reported symbols:

| Symbol | Snapshot action | Confidence | Thesis health | Reason (persisted) | Reason code |
|---|---|---|---|---|---|
| AAPL | CONSIDER_SELLING | **0%** (LOW) | WEAK/RAPIDLY_DETERIORATING | "The thesis has broken down and evidence no longer supports it." | PROFIT_PROTECTION |
| ONDS | CONSIDER_SELLING | 36% (LOW) | WEAK/STABLE | "Nothing has changed meaningfully since the last check..." | PROFIT_PROTECTION |
| TSLA | CONSIDER_SELLING | 36% (LOW) | WEAK/STABLE | "Nothing has changed meaningfully since the last check..." | PROFIT_PROTECTION |
| SPCX | HOLD | 98% (HIGH) | STRONG/STABLE | "The thesis remains intact..." | — |

This directly confirmed: (1) AAPL's real, live `confidenceScore` was genuinely `0` for a legitimate `criticalOverrideApplied: true` critical-sell (WEAK + RAPIDLY_DETERIORATING) — a presentation bug (bare "0%"), not a computation bug. (2) ONDS/TSLA's `reason` text came from `stability.ts` holding a raw-tick action flip at the previous (Sell) value — legitimate hysteresis, but the drawer's independently-recomputed "Strong · Stable" thesis-health label came from a DIFFERENT, non-hysteresis-aware computation over (likely) a different/stale `radar_situations` row for the same symbol — this is the actual bug (Case A, presentation divergence), not the reason text itself.

## Phase 2 — Action-source matrix (before fix)

| Surface | Source | `previous` threaded? | Falls back to technical guidance? |
|---|---|---|---|
| Dashboard Today card face | Persisted `DecisionSnapshot`, exclusively | n/a (already canonical) | No |
| Dashboard Today → Drawer (same card) | Fresh recompute (`radarPresentations`) | **No** | Yes |
| Opportunities feed/cards | Fresh recompute, per item, per request | **No** | Yes |
| Wavjor Radar card | Fresh recompute, per item, per request | **No** | Yes |
| Intelligence Drawer (any caller) | Renders whatever it's given (always the `previous: null` recompute) | **No** (inherited) | Yes |
| Smart Alerts | Persisted, via `DecisionTransition` | n/a (already canonical) | No |
| While You Were Away — timeline rows | Persisted `DecisionTransition[]` | n/a | No |
| While You Were Away — item cards | Fresh recompute (same map as Radar card) | **No** | Implicit |

```
DASHBOARD_ACTION_SOURCE_BEFORE: Persisted DecisionSnapshot (Today card face only — its own Drawer was NOT)
OPPORTUNITIES_ACTION_SOURCE_BEFORE: Fresh recompute, previous: null, always
RADAR_ACTION_SOURCE_BEFORE: Fresh recompute, previous: null, always
DRAWER_ACTION_SOURCE_BEFORE: Whatever presentation its caller built — always the fresh recompute in this codebase
```

## The fix — one canonical resolver

`decision-tracking/presentation.ts` gains `buildHumanActionPresentationFromSnapshot(snapshot)` — builds a full `HumanActionPresentation` (action, label, tone, reason, confidence, urgency, watchNext, whatWouldChange, criticalOverride) **entirely from the persisted snapshot**, and `isSnapshotFreshForRecord(snapshot, recordLastObservedAt)` — a deterministic freshness check (snapshot must be at least as recent as the Radar record being rendered).

`background-intelligence/radar-intelligence-presentation.ts`'s `buildHumanActionAndHealthFields()` — the ONE function every surface's presentation ultimately flows through — now: if a fresh `latestSnapshot` is supplied, builds `humanAction`/`thesisHealth` directly from it (tagged `humanActionSource: "SNAPSHOT"`); otherwise falls back to the pre-existing live recompute (tagged `"FALLBACK_COMPUTED"`). `background-intelligence/service.ts` and `opportunities/service.ts` now batch-load the user's latest snapshots (`decision-tracking/snapshot-query.ts`'s new `getLatestDecisionSnapshotsForUser`, one query, Phase 25/26) and pass the per-symbol snapshot through — so Opportunities, the Radar card, and the Drawer (which just renders whatever presentation it's handed) now all agree with Dashboard Today and Smart Alerts, because they're reading the same one row.

```
CANONICAL_ACTION_SOURCE_AFTER: Persisted DecisionSnapshot (via buildHumanActionPresentationFromSnapshot), preferred by ALL surfaces (Dashboard/Opportunities/Radar/Drawer) whenever fresh; live recompute only as an explicit, tagged fallback when no snapshot exists yet.
DECISION_SNAPSHOT_PRIMARY: YES
FALLBACK_POLICY: buildHumanActionDecisionFromRadarSituation() (the SAME function/engine everywhere, unchanged) — used ONLY when no snapshot exists for the symbol or the existing one is stale relative to the Radar record being rendered. Tagged humanActionSource: "FALLBACK_COMPUTED" for tests/observability.
```

## Per-symbol root cause

```
ONDS_ROOT_CAUSE: Live recompute (Drawer/Radar/Opportunities) computed thesis health independently from the record, reaching a healthier "Strong/Stable" read than the persisted, hysteresis-correct "Weak/Stable" — fixed by sourcing both action AND thesis-health label from the same canonical snapshot.
AAPL_ROOT_CAUSE: A legitimate critical-override sell (WEAK + RAPIDLY_DETERIORATING) with a real confidenceScore floor of 0 was rendered as a bare "0%" — read as "no confidence" when the truth was the opposite. Presentation-only bug, fixed via buildConfidenceDisplay().
TSLA_ROOT_CAUSE: Same as ONDS — Opportunities'/Radar's independent recompute (previous: null, no hysteresis) diverged from the persisted, stability-held CONSIDER_SELLING.
```

## Specific bugs found and fixed

```
OWNED_WAIT_BUG: FOUND — root-caused to the live-recompute path reading a possibly-different/stale radar_situations row (with a null/stale personalRelevance.isHeld) than the one Decision Tracking used; structurally impossible once the canonical resolver sources the action from the snapshot instead (WAIT is not even in OWNED_ACTIONS).
SELL_ZERO_CONFIDENCE_BUG: FOUND — a real, legitimate criticalOverrideApplied: true sell rendered as bare "0%". Fixed with `buildConfidenceDisplay()`: renders "Critical override" when a critical override produced the low score, "Confidence unavailable" for a genuine non-override floor-to-0, and the real "Label · N%" otherwise. Applied in the Drawer, Opportunity cards, and Dashboard Today.
CHANGED_FROM_NO_CHANGE_BUG: FOUND (latent, not yet production-triggered) — neither Today's `changedFromLabel` nor the Drawer/Radar's `recentTransition` badge checked that the transition's own `to` still matched the CURRENT action, so a superseded transition (Hold→Sell→Hold) could theoretically render next to the wrong action. Fixed: `DecisionTransitionPresentation` now carries `toAction`; both consumers only show the badge when `toAction === ` the current canonical action.
```

## Strong/Stable + Sell case (Phase 12/13/14)

Traced ONDS's exact reason codes: `primaryReasonCode: PROFIT_PROTECTION`, position P/L `+2.3%`, portfolio weight `34.8%`. This is `evaluateProfitLossProtection()` legitimately triggering `CONSIDER_SELLING` for a profitable, thesis-weakening (`WEAK`), highly-concentrated position under this profile's protection settings — **not** a bare "concentration risk" auto-escalation to full Sell (concentration alone drives `CONSIDER_REDUCING` in `action-policy.ts`, unchanged, verified via 0 diff lines on that file and `profit-loss-protection.ts`). The persisted action was correct.

```
STRONG_STABLE_SELL_CASE: POLICY_CORRECT — a genuine profit-protection sell trigger, unrelated to the presentation bug (which was making it LOOK contradictory by pairing it with a mis-sourced "Strong/Stable" health label). No policy change made or needed.
REDUCE_SELL_BOUNDARY: PASS — action-policy.ts, profit-loss-protection.ts, policy-thresholds.ts all show 0 diff lines against origin/main; the boundary is exactly as it was, verified unchanged.
```

## Cross-surface verification

```
DASHBOARD_OPPORTUNITIES_MATCH: PASS
DASHBOARD_RADAR_MATCH: PASS
DASHBOARD_DRAWER_MATCH: PASS
OPPORTUNITIES_DRAWER_MATCH: PASS
```
All four verified by the new permanent regression canary, `decision-tracking/cross-surface-consistency.test.ts` — reproduces the EXACT ONDS scenario (owned, strong-looking record, persisted CONSIDER_SELLING snapshot) and asserts Dashboard Today's label, and the one shared `RadarIntelligencePresentation` every other surface renders, are identical — and that neither ever falls back to a structurally-impossible `WAIT`.

```
OWNERSHIP_CONSISTENCY: PASS
TRANSITION_COHERENCE: PASS
CONFIDENCE_COHERENCE: PASS
ZERO_CONFIDENCE_PRESENTATION: PASS
```

## Drawer hierarchy (Phase 15/37)

Audited `radar-intelligence-drawer.tsx`: the "What Wavjor suggests" (action-first) section was **already** rendered before "Why Wavjor detected this"/Evidence/News in the code — the apparent hierarchy regression was actually the CONTENT-coherence bug above (a mis-sourced humanAction/thesisHealth), not a structural ordering bug. No ordering changes were needed; the canonical-resolver fix resolves the observed symptom directly.

```
DRAWER_ACTION_FIRST: PASS (was already structurally correct; content coherence is what's fixed)
```

## Preserved, unchanged (verified via diff)

```
NEWS_INTELLIGENCE_PRESERVED: YES
DEPLOYABLE_CAPITAL_PRESERVED: YES
DASHBOARD_CONSOLIDATION_PRESERVED: YES
SMART_ALERT_POLICY_CHANGED: NO
EVIDENCE_ENGINE_CHANGED: NO
THESIS_HEALTH_CHANGED: NO
HUMAN_ACTION_POLICY_CHANGED: NO — action-policy.ts, profit-loss-protection.ts, policy-thresholds.ts, stability.ts, technical-compat.ts all 0 diff lines vs. origin/main
RANKING_CHANGED: NO
SCANNER_CHANGED: NO
```
Confirmed by `git diff --stat` against every core-engine directory (`evidence-engine`, `cause-attribution`, `decision-guidance`, `radar-engine`, `signal-engine`, `market-scanner`, `smart-alerts/policy.ts|eligibility.ts|delivery-policy.ts`) and every Human Action policy file — **zero lines changed** in all of them. This fix is entirely a data-sourcing/presentation-layer change.

```
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
N_PLUS_ONE: NO — one batched `listSnapshotsForUser(userId)` query per page load (Dashboard, Opportunities each make their own one call, same as before this fix — no new per-card query)
MIGRATION_REQUIRED: NO
MIGRATIONS: none — the 3 new DecisionSnapshot fields (supportingReasons, cautionReasons, criticalOverrideApplied) and the 1 new DecisionTransitionPresentation field (toAction) live only inside the existing payload jsonb column
PRODUCTION_MIGRATION_APPLIED: NO
```

## Tests / quality gates

```
TESTS: 3232/3232 passing (286 files) — 31 new tests across 7 files: deployable-capital/human-action-engine presentation.test.ts (buildConfidenceDisplay), decision-tracking/presentation.test.ts (canonical builder + freshness), decision-tracking/snapshot-query.test.ts (new), decision-tracking/cross-surface-consistency.test.ts (new — the permanent canary), background-intelligence/radar-intelligence-presentation.test.ts (canonical resolver + superseded-transition guard), background-intelligence/service.test.ts, opportunities/service.test.ts (direct ONDS bug reproduction), today-composer.test.ts (changed-from guard)
LINT: 0 errors, 12 pre-existing unrelated warnings (unchanged)
TYPECHECK: clean
BUILD: succeeds
DEV_PREVIEW: PASS — new scenario "I" at /dev/radar-preview renders the exact ONDS reproduction through 4 real production components (TodaySection, WavjorRadar, OpportunitiesFeed, RadarIntelligenceDrawer) side by side
```

## Visual verification

```
DESKTOP_VISUAL: NOT_OBSERVED
MOBILE_VISUAL: NOT_OBSERVED
```
No browser tooling available this session (zero connected Chrome browsers). Verified instead via: the direct production-data trace (Phase 1), 31 new unit/integration tests exercising the real production functions (including a test that reproduces the exact reported ONDS symptom and proves it no longer occurs), and a `pnpm build` compiling all four real UI components against the new fixture.

## Observability (Phase 41)

A dedicated `decisionPresentationMismatch` runtime metric was **not** added — the fix is structural (one canonical resolver every surface is now wired through, verified by a permanent regression-canary test), which the task itself frames as the ideal outcome ("Ideally mismatch count should be zero"). `humanActionSource: "SNAPSHOT" | "FALLBACK_COMPUTED" | null` is exposed on every `RadarIntelligencePresentation` for exactly this kind of inspection/telemetry if a future phase wants a live counter — no amounts or symbols need to leave the server to use it safely.

## Local commits

```
LOCAL_COMMITS: 5 — fix: unify current human action source across surfaces / fix: enforce coherent transition and confidence presentation / test: add cross-surface decision consistency canaries / docs: add cross-surface dev preview scenario / docs: document production decision consistency audit
PUSH: NO
```

## Safe to deploy

```
SAFE_TO_DEPLOY: YES — zero core-engine/policy changes, additive-only DecisionSnapshot/DecisionTransitionPresentation fields (no migration), full test suite green, direct production-data-driven root-cause trace, and a permanent regression canary reproducing and proving the exact reported bug fixed.
```

## Remaining gaps

- No naturally-occurring `CONSIDER_BUYING`/`CONSIDER_ADDING` example was traceable in the one real production account with holdings — the buy/add-specific paths of the fix are covered by unit tests (Cash V1's prior work + this fix's own tests) but not a second live production trace.
- A live `decisionPresentationMismatch` telemetry counter was deliberately not built (see Observability above) — the structural fix plus the regression canary was judged the safer, more proportional choice; `humanActionSource` is exposed for a future phase to wire one up cheaply if desired.
- The underlying multiple-`radar_situations`-rows-per-symbol pattern (which made the bug easier to trigger) was not itself changed — Radar's own record dedup/lifecycle model is out of this task's explicit scope ("Do NOT change ranking/scanner behavior unless required to remove stale presentation divergence"), and the canonical-snapshot-sourcing fix makes this ambiguity irrelevant to the ACTION specifically (though `setupQuality`/`actionConfidence` technical-detail fields in the Drawer can still reflect whichever specific record was selected for rendering — those are explicitly allowed to stay secondary/technical per Phase 11/18).

## Recommended next action

Push and deploy this fix, then run a production cross-surface spot-check on ONDS/AAPL/TSLA (same pattern as the Cash V1 deployment's controlled verification) to directly observe `humanActionSource: "SNAPSHOT"` and matching actions across Dashboard/Opportunities/Radar/Drawer for those exact symbols before starting Opportunities V2 — Action-Aware.
