# Smart Alerts V3 — Report

Scope: Phase 11. Make alerts more useful, less noisy, semantically clearer, while preserving the existing Smart Alerts V2 policy foundation.

## Audit finding: most of V3 already existed under V2

Before writing anything, an audit of `src/features/smart-alerts/` found the taxonomy/dedup/flood-control machinery already mature:

| Roadmap ask | Already-existing implementation |
|---|---|
| 11.1 severity ≠ action | `SmartAlertSeverity`/`SmartAlertCategory`/`SmartAlertTone`/`SmartAlertDeliveryLevel` already 4 structurally separate dimensions |
| 11.2 deterministic dedup | `dedupKey`/`sourceEventId` deterministic from `DecisionTransition.eventId` (idempotent upsert), never timestamp-based |
| 11.3/11.4 flood control | `delivery-policy.ts`'s per-symbol cooldown + cross-symbol batch cap, CRITICAL/HIGH always bypass, losers downgraded (never dropped) |
| 11.6 critical position alerts from quiet protection | Already structural — Phase 5's protection-freshness-triggered runs flow through the exact same `runDecisionTracking` → `runSmartAlerts` call chain as any price-triggered run; no parallel engine exists to create one |

## 11.1 — the one real gap: reserved vocabulary that was never wired up

`SmartAlertReasonCode.THESIS_DETERIORATION_NO_ACTION_CHANGE` and `policy.ts`'s `isThesisWarningWorthy()` (owned, action unchanged, real thesis deterioration) both already existed — the EXACT "HOLD + important catalyst changed → no action change but worth watching" scenario the roadmap names. Neither was ever called from anywhere; `decisionTransitionId: string | null`'s own doc comment ("null for a non-transition (thesis-warning) alert") even anticipated the missing piece. Closed:
- New `buildThesisWarningAlert()` (builder.ts) + `buildThesisWarningSummary()` (copy.ts) — always `LOW` severity / `ACTIVITY_ONLY` delivery (never actionable, never interrupts).
- `decision-tracking/service.ts`'s `DecisionTrackingRunResult` gained an additive `previousSnapshots` field (previously computed internally, never returned) so Smart Alerts can compare against it without a second read.
- `service.ts`'s `runSmartAlerts()` now also checks every evaluated (not just transitioned) symbol for thesis-warning-worthiness — found and fixed a real bug in this same wiring: the function's early-return for zero material transitions short-circuited BEFORE the thesis-warning check could ever run.

## 11.5 — the other real gap: preferences collected but never read

`user_settings.alert_preferences` (a generic JSON column) is written by Settings and had exactly one existing reader (`background-intelligence/notification-store.ts`, one legacy key, a different notification source entirely) — Smart Alerts itself never read it at all. New `preferences.ts`: `CRITICAL_ONLY`/`POSITION_CHANGES`/`OPPORTUNITY_CHANGES`/`THESIS_CHANGES`/`ACTIVITY_ONLY_VISIBLE`, downgrade-only (mirrors `delivery-policy.ts`'s own discipline — never deletes, CRITICAL never suppressed), opt-out model (absent preferences = today's exact behavior). Deliberately a SEPARATE key set from the legacy UI toggles (`price`/`ai-signal`/etc.) — no Settings UI redesign, no conflict with existing keys, additive to the same JSON column, no migration. Wired into production (`loadSmartAlertPreferencesForUser`, applied last in the pipeline after cooldown/flood control).

## 11.7 — periodic summary foundation

New `periodic-summary.ts`'s `buildPeriodicSummary()` — a pure, deterministic composer grouping a window's non-critical alerts by category with deduplicated symbol lists. Deliberately excludes CRITICAL/HIGH (those already interrupted the user directly — summarizing them again would be spam twice). Foundation only, per the phase's own instruction: no new cron, no new delivery mechanism wired this phase.

## Tests

37 new: `thesis-warning.test.ts` (10 — builder invariants, `isThesisWarningWorthy` conditions, full service integration including the early-return bug fix and mutual exclusivity with real transitions), `preferences.test.ts` (8), `periodic-summary.test.ts` (5), plus the pre-existing suite re-verified unaffected (14 files, 81 total in `smart-alerts/`).

## Safety

```
ALERT_SEMANTICS: PASS (already correct, confirmed)
DEDUP: PASS (already correct, confirmed)
GROUPING: PASS (already correct — cooldown+dedup already collapse related events; no new grouping UI needed, no redesign)
FLOOD_CONTROL: PASS (already correct, confirmed)
PREFERENCES: PASS (real gap closed)
CRITICAL_POSITION_ALERTS: PASS (already structural, confirmed via Phase 5 integration)
PERIODIC_SUMMARY_FOUNDATION: PASS (foundation built, not wired to delivery)
CORE_POLICY_CHANGED: NO — policy.ts's severity/category/tone classifiers untouched
MIGRATION: NO
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
```

## Known remaining gaps

- `CATALYSTS` and `DAILY_SUMMARY` (named in the roadmap's own preference vocabulary) not implemented as preference keys — no catalyst-specific alert category currently exists to gate, and `DAILY_SUMMARY` requires the periodic summary to actually be scheduled/delivered (explicitly deferred — foundation only).
- Periodic summary has no delivery surface yet (no UI, no scheduled job) — by design this phase.
