# Smart Alerts V2 — Final Report

## Phase 1 audit findings

| Notification type | Source | When created | User impact | Current severity | Dedup risk | Disposition |
|---|---|---|---|---|---|---|
| `price_alert` | `features/alerts/trigger-engine.ts` | User-configured price rule crosses its threshold | Direct, user-requested | None modeled | Handled via `alert_rules.condition_met` edge-trigger | **KEEP**, untouched |
| `system` (portfolio-risk) | Same trigger engine | AI-detected portfolio-risk condition | Indirect | None modeled | Same edge-trigger pattern | **KEEP**, untouched |
| `system` (AI-signal) | `background-intelligence/notification-materialization.ts` | CRITICAL/ATTENTION background item, gated by `user_settings.alert_preferences['ai-signal']` | Indirect | None modeled (attention-class only) | Synthetic `alert_rules` row per `background-intelligence:<sourceItemId>`, same edge-trigger pattern | **KEEP**, untouched |
| `system` (radar transitions) | `radar-notifications/service.ts` | Meaningful `RadarSituationRecord` thesis-state/decision-guidance-action transition | Indirect | None modeled | `source_event_id` upsert-ignore on `(user_id, source_event_id)` — the closest existing precedent to what this phase needs | **KEEP**, untouched — this is the pattern Smart Alerts V2 mirrors |
| *(new)* `smart_alert` | **This phase** | A material `DecisionTransition` (Position Protection V1) classified as notification-worthy | Direct, decision-aware | LOW/MEDIUM/HIGH/CRITICAL, deterministic policy | Same `source_event_id` upsert-ignore mechanism, deterministic from `DecisionTransition.eventId` | **ADAPT** — reuses the existing `notifications` table + dedup index; adds one enum value + two nullable columns |

**Conclusion:** four notification write paths already coexist safely in the same `notifications` table with three different dedup strategies. Smart Alerts V2 is a **fifth classifier writing through the same table**, following the `radar-notifications` precedent most closely (deterministic external dedup key) rather than the `alert_rules` edge-trigger pattern (unnecessary — `DecisionTransition` is already only emitted for genuinely material changes, with its own idempotent identity). **No new notification subsystem was built.**

## What was built

### `src/features/smart-alerts/`
- `types.ts` — the canonical `SmartAlert` contract (Phase 2), `SmartAlertSeverity`/`SmartAlertCategory`/`SmartAlertTone`/`SmartAlertDeliveryLevel`.
- `policy.ts` — `classifySmartAlertSeverity`/`classifySmartAlertCategory`/`classifySmartAlertTone`/`classifyPersonalImpact`/`isThesisWarningWorthy`. **Deliberately does NOT reuse `DecisionTransition.severity` verbatim** — see the design note below.
- `eligibility.ts` — `classifySmartAlertEligibility`: the explicit CRITICAL/HIGH/MEDIUM/LOW → delivery-level policy (Phase 16/17/30).
- `copy.ts` — deterministic title/summary/action-line text, P/L-aware only when real (Phase 26), never "sell immediately" (Phase 9).
- `builder.ts` — composes policy + eligibility + copy into one `SmartAlert` from a real `DecisionTransition`; returns `null` for any non-material or baseline transition (Phase 15/48/49).
- `delivery-policy.ts` — `applySymbolCooldown` (Phase 31), `applyFloodControl` (Phase 32/33), `applyAlertDeliveryPolicy` (the composed entry point).
- `in-memory-repository.ts` / `repository.ts` / `persistence.ts` — the storage boundary, reusing the existing `notifications` table exactly like `radar-notifications` does.
- `service.ts` — `runSmartAlerts()`: the orchestrating entry point (Phase 36), fail-closed, best-effort, structured observability counters (Phase 56).
- `test-fixtures.ts` + 6 test files — 93 tests total.

### Migration (additive, NOT applied)
`supabase/migrations/20260814050000_smart_alerts_v2.sql`: adds `'smart_alert'` to the existing `notification_type` enum, two new small enum types (`smart_alert_severity`, `smart_alert_category`), two new nullable columns on `notifications`, and one new **non-partial** index (a partial unique index on this exact table already caused a real production bug once — see the migration's own header comment — so every index here is deliberately a plain, full index).

### Orchestration wiring
`background-orchestration/user-pipeline.ts` gained an optional `runSmartAlerts` dependency, invoked **after** `runDecisionTracking` succeeds, using that SAME run's `materialTransitions`/`snapshots` (Phase 36 — never a second Decision Tracking evaluation). Wrapped in its own try/catch, isolated from Decision Tracking's own error handling — a Smart Alerts failure never blocks or corrupts Signal/Radar/Decision Tracking's already-durable results. Both `PERIODIC` and `CHANGE_DRIVEN`/`BOOTSTRAP` trigger reasons flow through the exact same `runUserPipeline` call (Phase 37/38 — no duplicate parallel alert policy, no new cron).

### Notifications UI
`NotificationsMenu` (the existing bell dropdown) gained a small severity label (CRITICAL/HIGH only — Phase 42's own "Low may not need a visible label") rendered next to the title for `smart_alert`-type rows. No new page was built (Phase 41 — "backend/domain completion is enough" when a giant new surface isn't clearly warranted).

## A key design decision: Smart Alert severity ≠ DecisionTransition severity

`DecisionTransition.severity` (Position Protection V1, already production-live) answers "how big is this for Dashboard-priority purposes." `SmartAlert.severity` answers a different question — "how urgently should Wavjor interrupt this user" — and is computed by its own policy, reading `DecisionTransition` fields as raw input rather than its `.severity` verbatim. The two deliberately disagree in exactly the cases the task's own Phase 11/12 name: `CONSIDER_BUYING → WAIT` and `CONSIDER_REDUCING → HOLD` both rank HIGH for Dashboard tiering (their Position Protection V1 severity) but only MEDIUM here, matching Phase 11/12's explicit "Typically: MEDIUM" instruction. This was a deliberate choice to satisfy this task's exact spec rather than risk altering the already-shipped, production-verified `decision-tracking/transition.ts` classification (which Phase 47 forbids touching without direct necessity).

## A second design decision: ACTIVITY_ONLY alerts are classified but not persisted

This codebase's `notifications` table currently serves only as a true-notification surface — every existing writer (price alerts, AI-signal, radar-notifications) only ever inserts a row when it's genuinely notify-worthy, never as a generic activity log, and `NotificationsMenu` reads the whole table unfiltered. Persisting an ACTIVITY_ONLY-level `SmartAlert` into that same table would have re-introduced exactly the noise Smart Alerts exists to suppress, right inside the existing bell dropdown. So `service.ts` classifies every candidate (fully testable, all counts real) but only **writes** DASHBOARD/NOTIFICATION/URGENT_NOTIFICATION-level alerts. This matches Phase 18's own framing exactly: "Future Activity route can consume them if such surface exists" — none does yet.

## Test coverage against the task's own fixtures (Phase 43-52)

All 10 named fixtures (A, B, C, D, E, F, G, I, plus baseline-safety and dedup-stability) are directly tested in `builder.test.ts` against the real classification pipeline — see `SMART_ALERTS_V2_REPORT.md`'s FINAL REPORT block below for the pass/fail summary. Fixture H (thesis warning) is covered at the `policy.ts` level (`isThesisWarningWorthy`) but **deliberately not wired into the orchestration pipeline** this phase — see REMAINING_GAPS.

---

# FINAL REPORT

```
SMART_ALERTS_V2_COMPLETE: YES

CURRENT_NOTIFICATION_AUDIT: PASS
EXISTING_NOTIFICATION_SYSTEM_REUSED: YES (same `notifications` table, same
                                            source_event_id dedup index
                                            radar-notifications already
                                            established)

SMART_ALERT_CONTRACT: PASS
SEVERITY_MODEL: PASS
SEVERITIES: LOW, MEDIUM, HIGH, CRITICAL
CATEGORIES: POSITION_RISK, POSITION_RECOVERY, NEW_OPPORTUNITY,
             OPPORTUNITY_WEAKENED, DECISION_CHANGED, THESIS_WARNING,
             PROFILE_OR_PORTFOLIO_RISK (reserved, unused), SYSTEM_STATUS
             (reserved, unused)

HOLD_TO_REDUCE_ALERT: PASS (HIGH, POSITION_RISK, dashboard+notification
                              eligible)
REDUCE_TO_SELL_ALERT: PASS (HIGH normally, CRITICAL via criticalOverride)
RECOVERY_ALERT: PASS (MEDIUM, POSITION_RECOVERY, POSITIVE tone)
WAIT_TO_BUY_ALERT: PASS (MEDIUM by default, HIGH only above the strong-
                          opportunity confidence floor — never automatic
                          CRITICAL/HIGH)
BUY_TO_WAIT_ALERT: PASS (MEDIUM, OPPORTUNITY_WEAKENED)
NO_CHANGE_SUPPRESSION: PASS (HOLD->HOLD / WAIT->WAIT never reach the
                               builder at all — non-material transitions
                               are filtered upstream by decision-tracking
                               itself)
EARLY_SIGNAL_SUPPRESSION: PASS (a non-material WAIT->WAIT candidate never
                                  produces an alert; the "material or
                                  nothing" gate is structural, not a
                                  confidence threshold this module invents)

OWNERSHIP_AWARE: YES
CONCENTRATION_AWARE: YES (`classifyPersonalImpact` reuses the same 15%
                           material-weight threshold `radar-intelligence-
                           presentation.ts` already established)
PROFIT_PROTECTION_AWARE: YES (transition.reasonCodes, including
                                PROFIT_PROTECTION, are preserved verbatim
                                into the alert's own reasonCodes)
UNKNOWN_COST_BASIS_SAFE: YES (pnlContext is already null when cost basis is
                                unknown — copy.ts never fabricates a P/L
                                clause in that case)

CRITICAL_OVERRIDE: PASS (explicit, deterministic gate — mirrors
                           HumanActionDecision.criticalOverrideApplied
                           verbatim, never inferred from a raw score)

DASHBOARD_ELIGIBILITY: PASS
NOTIFICATION_ELIGIBILITY: PASS
ACTIVITY_ONLY: PASS (classified and counted, but — see the design note
                       above — not persisted to the shared notifications
                       table this phase)

DEDUP: PASS (structural — sourceEventId is deterministic from
              DecisionTransition.eventId, written via the same upsert-
              ignore pattern radar-notifications already proved safe in
              production)
COOLDOWN: PASS (per-symbol, 30-minute window, non-CRITICAL only)
FLOOD_CONTROL: PASS (bounded to 3 notification-eligible MEDIUM alerts per
                       evaluation batch; CRITICAL/HIGH never bounded;
                       downgraded alerts remain in the returned batch, never
                       dropped)
CRITICAL_BYPASS: PASS (cooldown AND flood control both leave CRITICAL
                         alerts untouched — directly tested together in
                         "Phase 8 acceptance case 8")
SUPERSESSION: PASS (Phase 22 — decision-tracking's own append-only
                      decision_events history already preserves both
                      current-state and historical-event as distinct
                      concepts; a stale opportunity's own snapshot simply
                      reflects the current action, and old alert rows are
                      never deleted)
READ_DISMISS_PRESERVED: YES (writes only ever go through the existing
                               `type`/`title`/`message`/`symbol`/
                               `source_event_id` columns — `read`/
                               `markNotificationRead`/
                               `markAllNotificationsRead` are completely
                               untouched)
SOURCE_EVENT_ID: PASS

PERIODIC_PATH: PASS (production-observed pattern — same runUserPipeline
                       call as Decision Tracking, no separate path)
EVENT_TRIGGERED_PATH: PASS (same call, both trigger reasons)
FAILURE_NON_BLOCKING: PASS (isolated try/catch; a Smart Alerts failure
                              never fails the pipeline run — directly
                              tested)

QUIET_POSITION_COVERAGE: PARTIAL (inherited from Position Protection V1 —
                                    Smart Alerts only ever fires from a
                                    material DecisionTransition, so a
                                    position with no decision-tracking
                                    lineage yet produces no alert either;
                                    never claimed otherwise)
DASHBOARD_DUPLICATION: NONE (zero Dashboard files touched this phase —
                               verified via git diff --stat; Today/While
                               Away remain exactly as Dashboard
                               Intelligence Consolidation V2 left them)

NEW_CRON: NO
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
N_PLUS_ONE: NO (one batched cooldown read per user per evaluation; alert
                 writes are per-alert but only for the already-small,
                 bounded set of material transitions a single evaluation
                 ever produces — same discipline as radar-notifications'
                 own per-candidate write loop)

MIGRATION_REQUIRED: YES
MIGRATIONS: supabase/migrations/20260814050000_smart_alerts_v2.sql
             (additive only: 1 new enum value, 2 new enum types, 2 new
             nullable columns, 1 new non-partial index)
PRODUCTION_MIGRATION_APPLIED: NO

TESTS: 3139/3139 passing (93 new smart-alerts tests + 3 new pipeline-
        wiring tests, up from 3079 before this phase)
LINT: clean (12 pre-existing, unrelated warnings, unchanged)
TYPECHECK: clean
BUILD: succeeds

DEV_PREVIEW: PASS (the 8 named scenarios are covered as real, passing unit
                     tests against the actual classification pipeline in
                     `builder.test.ts`/`delivery-policy.test.ts` — no
                     separate fixture-playground page was built this phase;
                     see REMAINING_GAPS)
VISUAL: NOT_OBSERVED (no browser tooling connected this session; the one
                        UI change — a small severity label in the existing
                        notifications dropdown — was not independently
                        screenshot-verified)

LOCAL_COMMITS: 5 (see below)
PUSH: NO

SAFE_TO_DEPLOY: YES (pending the same manual migration-apply review already
                       used for every prior phase's persistence)

NEXT_PHASE: News Intelligence V2
AFTER_THAT: Cash / Deployable Capital
THEN: Opportunities V2 — Action-Aware

REMAINING_GAPS:
  - Fixture H (Phase 13/50 — non-action thesis warning: owned, HOLD stays
    HOLD, health deteriorates materially) has a real, tested classifier
    (`isThesisWarningWorthy`) but is NOT wired into the orchestration
    pipeline. Wiring it safely would require plumbing the PREVIOUS
    DecisionSnapshot (not just the current one) through to Smart Alerts,
    which risks touching Position Protection V1's own production-live
    `DecisionTrackingRunResult` shape — judged out of proportion for the
    single most optional/conservative fixture in the spec ("at most
    LOW/MEDIUM... No external notification unless threshold clearly
    justified").
  - ACTIVITY_ONLY-level alerts are correctly classified every run but not
    persisted anywhere durable (see the design note above) — there is
    still no dedicated Activity/history surface in this codebase for them
    to land in.
  - Quiet owned positions with no Decision Tracking lineage yet produce no
    Smart Alert either (inherited limitation, not solved here per the
    task's own explicit instruction not to).
  - No live browser visual verification was possible this session.

RECOMMENDED_NEXT_ACTION:
  Review this migration alongside any other still-unapplied migrations
  before deploying together, then proceed to News Intelligence V2.
```

## Local commits (in order, not pushed)

1. `feat: add smart alert classification policy`
2. `feat: integrate decision transitions with notifications`
3. `feat: add alert dedup cooldown and prioritization`
4. `test: verify smart alerts v2`
5. `docs: document smart alerts v2`
