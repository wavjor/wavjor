# Activity + Decision History V1 — Report

Scope: Phase 6 of the autonomous core build. Operational product history — "what did Wavjor think, what changed, why, when, what is current now." Explicitly NOT the later Research Decision Memory system.

## 6.1 Audit of existing history sources

| Source | What it captures | Canonical? |
|---|---|---|
| `decision_events` (Decision Tracking) | MATERIAL Human Action transitions only (action change) — already append-only, idempotent, deterministic `explanation`/`reasonCodes` | Yes — the only source for ACTION_CHANGED |
| `radar_history` (Radar Engine) | Lifecycle/severity/relevance/freshness deltas + evidence added/removed, immutable append-only | Yes — the only source for thesis/evidence-level changes that don't flip the action |
| Smart Alerts | Alert-worthy notifications, itself sourced FROM `decision_events`'s material transitions | Downstream consumer, not a separate source |
| notifications | Delivery record, sourced from Radar/Smart Alerts | Downstream consumer |
| While You Were Away (`today-composer.ts`) | Already reads `DecisionTransition[]` directly | Already using the canonical source — confirmed, no rewire needed |

**Key finding**: `decision_events`' own doc comment is explicit that a no-op re-evaluation (HOLD→HOLD, thesis health drifting without flipping the action) updates the snapshot but never appends a transition. This means `decision_events` ALONE cannot represent "thesis improved, action unchanged" / "setup resolved" / "catalyst changed" — exactly the ACTIVITY_ONLY category the roadmap calls out (6.6). `radar_history` is the missing, already-existing, already-persisted source for exactly that gap — no new persistence needed, no reconstructed state, nothing lost.

## 6.2–6.3 Activity taxonomy + canonical contract

New `src/features/activity/`:
- `types.ts` — `ActivityEvent` (eventId, userId, symbol, occurredAt, category, severity, title, summary, previousAction, actionAtEvent, currentActionNow, decisionBasis, reasonCodes, sourceType, sourceEventId, isMaterial, groupKey) and `ActivityCategory` (`ACTION_CHANGED | THESIS_STRENGTHENED | THESIS_WEAKENED | THESIS_INVALIDATED | THESIS_RECOVERED | SETUP_CONFIRMED | SETUP_RESOLVED | IMPORTANT_EVIDENCE_CHANGE | INFORMATIONAL`) — the roadmap's own vocabulary, trimmed to what the two real sources can honestly support (no `PORTFOLIO_RISK_CHANGE`/`RISK_FIT_CHANGE`/`POSITION_PROTECTION_EVENT` yet — nothing currently persists a queryable event for those; documented as an open gap, not fabricated).
- `mappers.ts` — `mapDecisionTransitionToActivity()` / `mapRadarHistoryEventToActivity()`, pure, deterministic, zero re-judgment of materiality (both sources are already gated at their own layer). Radar's own `RadarLifecycleState` (NEW/ACTIVE/STRENGTHENING/WEAKENING/RESOLVED/INVALIDATED) is used directly as the thesis-transition signal — there is no separately-persisted `ThesisState` history to draw from, so this is an honest mapping of the real operational vocabulary, not an invented second taxonomy.

## 6.4 Current vs. historical

`currentActionNow` is never derived from history — `service.ts`'s `withCurrentActionNow()` is a separate pass that reads the canonical `DecisionSnapshot` (`listLatestSnapshots`, the same batched, canonical resolver every other surface uses) and threads it onto each already-built activity item. `actionAtEvent`/`previousAction` (what was true at that moment) are structurally distinct fields from `currentActionNow` (what's true right now) — a caller can never confuse the two.

## 6.5 Immutability

Trivially satisfied — this phase adds a pure READ projection over two already-immutable, already-append-only stores. Nothing here writes, rewrites, or reinterprets a stored row.

## 6.6 ACTIVITY_ONLY home

Satisfied structurally, not by a new suppression flag: `radar_history`-sourced activity (thesis strengthened/weakened/recovered, setup confirmed/resolved, evidence changes) is a NEW read surface (`getSymbolActivityDetail`) that nothing currently wires to a notification/push channel — so a "thesis improved, action unchanged" event is visible to a caller that queries Activity, without ever ringing a bell, by construction (there's no code path connecting it to `notifications`).

## 6.7 Materiality

Both source streams are already materiality-gated upstream (decision_events: material-only by construction; radar_history: the engine only appends on a genuine lifecycle/evidence/severity/relevance/freshness delta). This module never needs — and doesn't implement — a second materiality filter; `ActivityEvent.isMaterial` is `true` unconditionally, documented as such rather than left implicit.

## 6.8 Dedup / grouping

`getSymbolActivityDetail()` dedupes by source lineage (`${sourceType}:${sourceEventId}`), never naive same-minute collapsing — proven with a test asserting two genuinely distinct Radar history events 30 seconds apart both survive. `groupKey` (`${sourceType}:${symbol}`) is exposed for presentation-layer collapsing decisions, kept separate from the dedup logic itself.

## 6.9–6.10 Decision / thesis journey

Directly supported: `getSymbolActivityDetail()` returns the full merged, sorted timeline for one symbol, so a caller can render the real chronology (e.g. WAIT → CONSIDER_BUYING → HOLD → CONSIDER_REDUCING) without forcing an artificial lifecycle — no synthetic states are invented; a gap in the timeline is just a gap.

## 6.11 Important evidence history

Deliberately thin, matching the phase's own instruction not to persist full Evidence Engine state every tick: `IMPORTANT_EVIDENCE_CHANGE` events carry only `evidenceAdded`/`evidenceRemoved` refId counts (already computed and persisted by `radar_history` itself) — never a second copy of full evidence bundles. Full immutable Decision Memory is explicitly deferred, per the roadmap.

## 6.12 Query services

`getRecentActivityForUser(userId, filter, repo)` — portfolio-wide, `decision_events` only, ONE bulk bounded read (`listRecentEvents`), no N+1. `getSymbolActivityDetail(userId, symbol, filter, repos)` — one symbol, adds a single bounded `radar_history` read for that symbol's own situation (never a portfolio-wide fan-out — this function is scoped to a symbol/asset detail view by design). Both support `sinceIso`, `limit` (bounded, default 20, max 100), and opaque cursor pagination (same pattern as `discovery-feed/query.ts`'s `encodeCursor`). Thin server actions (`actions.ts`) wire both into real session-derived, RLS-scoped repository reads — `userId` always re-derived server-side, never client-supplied.

## 6.13 While You Were Away

Confirmed already compliant — `today-composer.ts`'s `buildDecisionEventTimeline()` already reads `DecisionTransition[]` directly, the exact same canonical `decision_events` source this phase's own `ACTION_CHANGED` mapping wraps. No competing history model was created; no rewire was needed or attempted (lower risk than forcing a migration to the new contract for a component Phase 1 already hardened this run).

## 6.14 Smart Alert relation

Unchanged — Smart Alerts continues to read the same `decision_events` material transitions it always has; this phase adds a read-side presentation layer over the same source, never a second alerting concern.

## 6.15 Scale

No new table, no new indexes needed — both underlying tables (`decision_events`, `radar_history`) already exist with their own bounded-read discipline (`MAX_BOUNDED_ROWS`). This phase adds zero write load.

## Tests

27 new: `mappers.test.ts` (10 — every lifecycle-transition category, invalidation/resolution reason surfacing, symbol threading), `service.test.ts` (7 — bulk vs. per-symbol sourcing, pagination round-trip, cross-user isolation, same-minute dedup, missing-situation fallback, current-vs-historical separation).

## Safety

```
CORE_POLICY_CHANGED: NO — zero diffs to decision-tracking, radar-engine, human-action-engine.
MIGRATION: NO — reuses decision_events/radar_history verbatim.
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
```

## Known remaining gaps

- `PORTFOLIO_RISK_CHANGE`/`RISK_FIT_CHANGE`/`POSITION_PROTECTION_EVENT` categories from the roadmap's own taxonomy have no persisted, queryable event source yet (Phase 5's protection-freshness gate causes a heavy-pipeline run, but doesn't itself append a distinct "protection check" event distinguishable from an ordinary Signal/Radar run) — left out of `ActivityCategory` rather than fabricated. Would need a small additive event append inside the protection-triggered path, a reasonable Phase 6.x follow-up, not attempted this session to keep blast radius contained.
- No UI wiring beyond the two server actions — per this run's own Absolute No-Design Rule, a real Activity page/timeline UI is explicitly deferred to the owner-led design phase.
