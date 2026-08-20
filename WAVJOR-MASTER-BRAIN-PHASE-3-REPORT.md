# Wavjor Master Brain — Phase 3 Report

Real Shadow Activation / Supabase Repository / Observability. Local commit base: `9c7b89d` (Phase 2), on top of `7f8fa39` (Phase 0–1) and `eaed917` (legacy cleanup). None rewritten. This phase adds one new local commit, not pushed.

Phase 2 was re-read and re-verified before any Phase 3 code was written (§3.1) — no abstraction from Phase 0–2 was rewritten; every change below is additive activation of what Phase 2 deliberately left inert.

---

## 3.1 Phase 2 verification (before modifying anything)

Re-inspected `9c7b89d` directly (not from memory): confirmed `SetupState`'s global-only boundary (`assertNoPersonalFields()` still runs inside `toSetupState()`'s return path, unchanged), `computeSetupStateHash()`'s exact included/excluded fields, `evaluateSetupStateMaterialChange()`'s seven material rules (direction/band/±15 score/time-horizon/reliability-band/STALE-transition/evidence-set), the shadow service's two-layer failure isolation, the OPTIONAL `runShadowSetupStateGeneration` hook already wired into `user-pipeline.ts`'s sequencing, and the migration schema (two tables, no `user_id`, RLS, no client write policy). No defect was found in any of these — Phase 3 only activates them; none was rewritten.

---

## A. Migration preflight

**LINKED_MIGRATION_STATE_BEFORE:** Ran `supabase migration list --linked` against the real linked project (`tirgsclrmsififkhbtso`). All 38 prior migration timestamps (`20260725204319` → `20260819010000`) matched local↔remote exactly, in order, zero gaps, zero drift. `20260820000000` (the Master Brain shadow migration) was the **only** local-only entry — confirming all three prior reports' "not applied remotely" claim was still accurate at the start of this phase.

**SHADOW_MIGRATION_VALIDATED:** YES. Full checklist:
- Read the complete SQL file directly (not from memory/comments).
- **Additive only** — two `create table` statements, zero `alter`/`drop` against any existing object.
- **No `user_id` column** in either table — confirmed both by direct SQL read and by a live `information_schema.columns` query post-apply (11 columns on `master_brain_shadow_setup_state`, 9 on `_history`, none named `user_id`).
- **RLS enabled on both** — confirmed live via `pg_class.relrowsecurity = true` for both tables.
- **No insert/update/delete policy for anon/authenticated** — confirmed live via `pg_policies`: exactly one policy per table, both `cmd = SELECT`, `roles = {authenticated}`.
- **Service-role remains the sole write authority** — no other write path exists (structural: no client policy grants a write).
- Ran every available static/remote validation command in this environment: `supabase migration list --linked`, `supabase db push --linked --dry-run` (confirmed exactly this one file would be pushed, nothing else), `supabase db lint --linked` (2 pre-existing warnings, both in unrelated functions — `extensions.trigger_orchestration_run`, `public.reduce_position` — identical before and after apply, zero new findings). `supabase db diff --linked` requires a local Docker shadow database, genuinely unavailable in this environment (documented, pre-existing limitation since Phase 0–1) — not a new blocker, and not needed here since the SQL is purely additive (nothing to "diff" against existing objects).

**SHADOW_MIGRATION_APPLIED:** YES — applied via `supabase db push --linked --yes`. Post-apply `migration list --linked` shows all 39 migrations now matched local↔remote, zero drift.

---

## B. Supabase shadow repository

`src/features/master-brain/shadow/supabase-repository.ts` (new) — `createSupabaseShadowSetupStateRepository({client, adminClient})`, implementing the exact same `ShadowSetupStateRepository` interface the in-memory implementation already satisfied (no duplicated domain logic — the interface is the single source of truth, defined once in `repository.ts`). Mirrors `decision-tracking/repository.ts`'s proven conditional-UPDATE/INSERT-fallback pattern exactly, with server-only, client/adminClient split (reads via `client`, writes via `adminClient`, since both tables are genuinely global and grant no client write policy).

Supports: `getLatest`, `listLatestForSymbols` (batched, single query), `save` (idempotent, order-safe upsert — see §C), `appendHistoryEvent` (idempotent by `event_id`, unique-violation `23505` swallowed exactly like `decision_events.appendEvent`), `listHistoryForSymbol` (ordered by `occurred_at`, bounded to 500 rows like every other engine repository).

No browser/client mutation path exists — `createSupabaseShadowSetupStateRepository` is `server-only` (import guard), only ever constructed inside `background-orchestration/persistence.ts`.

---

## C. Out-of-order protection (§3.4)

Extended `ShadowSetupStateRepository.save()`'s return type from `Promise<void>` to `Promise<{ applied: boolean }>` — a structural, additive change to the interface Phase 2 itself owns (updated both implementations + all call sites/tests, no separate contract invented).

**Exact contract** (documented in `repository.ts`'s own doc comment):
- A strictly **newer** `evaluatedAt` always applies.
- An **equal** `evaluatedAt` (a retried evaluation of the literal same instant — deterministically identical output) applies harmlessly — never treated as a rejection.
- A strictly **older** `evaluatedAt` is rejected (`applied: false`) — never overwrites the newer current row.

**In-memory implementation:** single comparison (`existing.state.version.evaluatedAt > incoming.evaluatedAt` → reject), correct by construction since JS is single-threaded — no mutex needed or added.

**Supabase implementation:** conditional `UPDATE ... WHERE symbol = ? AND evaluated_at <= ?` (note `.lte`, not `.lt` — the one deliberate difference from `decision-tracking`'s pattern, documented in the repository's own doc comment, since an equal timestamp must apply, not just an older one); if zero rows matched, falls back to `INSERT`, which either succeeds (no row existed) or fails on the primary-key uniqueness constraint (existing row is strictly newer) — that failure is swallowed and reported as `applied: false`. This is a DB-atomic guard enforced by Postgres itself, safe across distributed workers — no in-process mutex anywhere.

**Concurrency/order tests added:**
- `repository.test.ts` (in-memory): 3 new tests — newer supersedes, older rejected + never overwrites, equal is harmless.
- `supabase-repository.test.ts` (new, 11 tests total): a purpose-built fake Postgrest client with two real in-memory backing tables (not a call-log mock) genuinely exercises the conditional-UPDATE/INSERT-fallback code path — newer supersedes, older rejected + never overwrites, equal is harmless, plus serialization round-trip, no-user-state, service-role-boundary, and idempotent-history-append tests.
- `setup-state-shadow-service.test.ts`: 2 new tests proving the SERVICE layer correctly counts `staleWriteRejections` and skips history-event creation for a rejected write, and treats an equal-evaluatedAt retry as harmless (not a rejection).

The shadow service (`setup-state-shadow-service.ts`) now sequences: read `previous` → evaluate materiality against it → attempt `save()` → only if `applied` is true does it count as `processed` and, if material, append a history event. A rejected (stale) write is counted (`staleWriteRejections`) but never fabricates a history entry for a transition that didn't really happen in persisted time order.

---

## D. Production orchestration injection (§3.5)

`background-orchestration/persistence.ts` now genuinely constructs and injects `runShadowSetupStateGeneration` — this is the explicit point of Phase 3, and the Phase 2 isolation test that asserted the opposite has been intentionally revised (§I explains exactly what changed and why the underlying safety property is still intact).

`resolveShadowSetupStateGenerationForProduction(adminClient)` — new function, called **once** per orchestration tick (inside `getBackgroundUserPipeline`, itself called once per `runDueOrchestration` tick, same discipline as `resolveDiscoveryCandidatesForProduction`): reads the feature flag once, and only if enabled constructs the real Supabase-backed repository and returns the hook function; otherwise returns `undefined`.

**Zero additional cost when enabled:** reuses `signalResult.signals` (this run's own already-computed Signal output) — confirmed by direct inspection: no `fetch`/`getQuotes`/FMP/FRED call anywhere in `signal-engine-adapter.ts`, `setup-state-comparison.ts`, `setup-state-material-change.ts`, `setup-state-shadow-service.ts`, or `supabase-repository.ts`. No new scheduler, no new global scan, no duplicate Signal evaluation — the hook runs exactly once, immediately after Signal persists, exactly where Phase 2 already placed the call site in `user-pipeline.ts` (unchanged this phase).

---

## E. Feature / kill switch (§3.7)

Reused the codebase's **existing** DB-backed feature-flag system (`features/feature-flags/`, the same one gating `global_market_scanner` and `market_intelligence_v2_discovery`) — no second flag system invented. New key: `MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY = "master_brain_shadow_setup_state"` (`feature-flags/keys.ts`).

- **Default explicit:** OFF — a missing `feature_flags` row evaluates to `false` (`isFeatureFlagEnabled`'s own proven, tested contract, `feature-flags/service.test.ts`, unchanged). No row is inserted by this phase — rollout stays at 0 until an operator explicitly creates+enables it via the existing generic admin Feature Flags panel (no code change needed there — it's already fully dynamic, keyed by string).
- **OFF stops shadow writes only:** when disabled, `resolveShadowSetupStateGenerationForProduction` returns `undefined`, and `runShadowSetupStateGeneration` is entirely absent from the executor's dependencies — the exact same "absent = pre-existing behavior" path Phase 2 already proved inert (`user-pipeline.test.ts`'s "without an injected runShadowSetupStateGeneration..." test, unchanged, still passing).
- **No user-facing setting** — evaluated with no `userId` (purely global, read once per tick, mirroring `GLOBAL_MARKET_SCANNER_FLAG_KEY`'s own pattern exactly).
- **No decision-modifying admin ability** — the flag can only turn shadow *persistence* on/off; it has zero code path into Signal/Radar/Decision Tracking/HumanAction/Smart Alerts.

---

## F. Observability (§3.8)

`ShadowSetupStateGenerationResult` (returned by `runShadowSetupStateGeneration()`) extended with every counter the spec named: `attempted`, `produced`, `adapterFailures`, `persistenceFailures` (plus `failures` = their sum, kept for Phase 2 backward compatibility), `materialTransitions`, `nonMaterialEvaluations`, `equivalenceMatches`, `equivalenceMismatches`, `intentionallyExcludedLifecycleCount`, `staleWriteRejections`, plus `reasonCodeCounts` (§H below). All aggregate, bounded-cardinality counters — no per-signal/per-user log line, no user identifier required anywhere in this data (SetupState is symbol-scoped, not user-scoped). A mismatch or failure is logged once per occurrence at `console.error` with bounded, field-level detail (never a full payload dump) — same discipline as every other error log already in this codebase.

Deliberately NOT built this phase: a dedicated DB counter table + admin UI card (the `increment_fmp_usage`/"System Health card" pattern this codebase already has for FMP observability). The spec explicitly scoped this phase as NOT including UI cutover; the returned aggregate object plus structured logs is the "lightweight operational observability" the spec asked for. Wiring these counts into a persisted, admin-visible counter is a reasonable, bounded Phase 4 follow-up if real production volume makes log-based observation insufficient.

---

## G. Equivalence results (§3.9)

`runShadowEquivalenceHarness()` (built in Phase 2, previously only unit-tested against fixtures) is now wired **live** into the per-signal loop in self-comparison mode: it independently re-derives each invariant field from the legacy `WavjorSignal` and compares against this signal's freshly-adapted `SetupState`. Counted, logged on mismatch (field-level, never a full payload), never blocking (`try/catch` isolates it from the persistence flow entirely — a harness failure logs and moves on, doesn't even prevent this signal's own `processed` count).

**Honest characterization, not oversold:** under today's correct adapter code, this self-comparison is provably always `EQUIVALENT` (both sides are ultimately derived from the same `toSetupState()` computation, and the harness's own independent re-derivations — e.g. `dataAvailability` from `evidence.length > 0` — match the adapter's own wiring exactly). It exists as a **forward-looking regression canary**: it will catch a future divergence between the adapter's mapping and the harness's independent recomputation the moment one is introduced, in real production data, not just in a test fixture. The stronger, cross-user/cross-tick "does the invariance proof hold for real production data" check (comparing two different users' independently-computed Signal→SetupState conversions for the same symbol against each other) is a natural, more powerful Phase 4 follow-up — explicitly deferred here (see §O), not attempted as a rushed addition to this phase.

A genuine field-level MISMATCH (with reason string) is already proven end-to-end by Phase 2's own `setup-state-comparison.test.ts` (`"reports a MISMATCH with a field-level reason when comparing against a genuinely stale shadow record"`), unchanged and still passing this phase — re-verified, not re-derived, since forcing an organic mismatch at the service layer would require contriving an artificial adapter bug.

---

## H. Material-change observation support (§3.10)

`evaluateSetupStateMaterialChange()`'s thresholds (strength-delta 15, only-STALE-is-material) were **not touched** — this phase adds measurement, not policy changes, per the spec's explicit instruction. `reasonCodeCounts: Record<string, number>` (new field on `ShadowSetupStateGenerationResult`) tallies how often each of the seven material reason codes (`setup:direction-changed`, `setup:strength-band-changed`, `setup:strength-score-material-move`, `setup:time-horizon-changed`, `setup:reliability-boundary-crossed`, `setup:freshness-stale-transition`, `setup:evidence-set-changed`) actually fires across a batch — directly answers "how frequently each rule fires" and "how often a rule causes material events" once real data accumulates. Comparing `materialTransitions` against `nonMaterialEvaluations` over time (both already tracked) answers "is obvious churn occurring."

**Explicitly deferred, not built:** a "near-miss" counter (e.g. strength-score deltas just below the 15-point bar) that would help answer "are potentially meaningful changes being suppressed." Building this would require picking an arbitrary margin constant as though it were already-reasoned policy, which risks exactly the kind of premature calibration §3.10 explicitly warns against. Flagged as the natural first thing to add once `reasonCodeCounts`' real distribution gives a data-driven basis for choosing a margin (§O).

---

## I. Failure isolation (§3.6)

Three independent layers, unchanged in structure from Phase 2, extended in scope:
1. `setup-state-shadow-service.ts` wraps the adapter call, the equivalence self-check, and the persistence call in **three separate** try/catches per signal (previously one) — an adapter failure, an observability failure, and a persistence failure are now each isolated from each other, not just from the rest of the batch.
2. `user-pipeline.ts`'s call site (unchanged this phase) wraps the entire shadow-generation call in its own try/catch — Radar always runs regardless of shadow outcome.
3. Tests (all passing, several extended/added this phase): a malformed signal throwing inside the adapter is isolated; a repository method rejecting is isolated (now split into `adapterFailures`/`persistenceFailures` counters so isolation is provable per-layer, not just in aggregate); at the pipeline level, an injected `runShadowSetupStateGeneration` that always throws still yields `run.status === "SUCCEEDED"` with Radar's own situations persisted normally (existing test, unchanged, still passing).

**Isolation test revision (§3.1/§3.11 boundary, not a weakening):** `shadow/isolation.test.ts`'s Phase 2 describe block asserted `persistence.ts` never imports master-brain and never populates the hook — that assertion is now **intentionally obsolete**, since activating exactly this wiring is Phase 3's explicit objective. It has been replaced with three new tests proving the boundary that actually matters now: (1) `persistence.ts` DOES construct the real repository and populate the hook, (2) that wiring is gated behind `MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY` with an explicit `if (!enabled) return undefined` disabled path, (3) the flag key itself is declared and defaults closed. The load-bearing invariants that were never in question — no live UI/read path (`today/`, `radar/`, `history/`, `radar-tracking/`, `decision-tracking/`) imports `@/features/master-brain`, `background-orchestration/service.ts` still doesn't import it, and the `user-pipeline.ts` hook is still type-only/optional — are unchanged, still asserted, still passing.

---

## J. Database post-apply verification

Live-queried the linked project directly (not inferred from the migration file) after applying:
- **Columns:** `master_brain_shadow_setup_state` has exactly 11 columns (`symbol, mode, direction, strength_score, strength_band, time_horizon, state_hash, payload, evaluated_at, created_at, updated_at`); `_history` has exactly 9 (`event_id, symbol, mode, previous_state_hash, new_state_hash, reason_codes, payload, occurred_at, created_at`). No `user_id` in either.
- **RLS:** `relrowsecurity = true` on both tables.
- **Policies:** exactly one `SELECT`-only policy per table, scoped `to authenticated` — zero insert/update/delete policy for `anon` or `authenticated`.
- **Lint:** `supabase db lint --linked` before and after apply produced byte-identical output (2 pre-existing, unrelated warnings) — zero new findings from this migration.
- **Migration list:** all 39 migrations now matched local↔remote, zero drift.

No discrepancy found — activation proceeded per §3.13's own instruction.

---

## K. Production behavior

**USER_FACING_DECISION_BEHAVIOR_CHANGED: NO**
**TODAY_RADAR_HISTORY_READ_PATH_CHANGED: NO**
**HUMAN_ACTION_POLICY_CHANGED: NO**
**DECISION_TRACKING_MATERIALITY_CHANGED: NO**
**SMART_ALERT_BEHAVIOR_CHANGED: NO**
**NEW_LLM_CALLS: 0**
**MATERIAL_PROVIDER_CALL_INCREASE: NO**

Evidence: zero files under `features/human-action-engine/`, `features/decision-tracking/`, `features/signal-engine/`'s own logic, `features/radar-engine/`, `features/intelligence-engine/`, `features/market-scanner/`, portfolio RPCs, `lib/market-data.ts`, or `lib/portfolio-metrics.ts` were modified this phase. The production build's route manifest and page sizes are byte-identical to the Phase 0–1/Phase 2 baselines (`/today` 2.23 kB, `/radar` 10.8 kB, `/history` 4.9 kB) — 41 routes, unchanged. The shadow feature flag defaults OFF (no row exists), so even once this code is deployed, shadow generation remains a no-op until an operator explicitly enables it — and this session did not push/deploy anything (see §M).

---

## L. Test results

Full suite: **370 test files, 4054 tests, all passing** (up from Phase 2's 369 files / 4034 tests — 1 new file, 20 net new tests across extended files; no existing test was deleted, and the one Phase 2 test whose own premise this phase intentionally invalidated was revised, not deleted — see §I). Typecheck clean. Lint clean (13 pre-existing, unrelated warnings — identical set to every prior phase). Build green, 41 routes, sizes unchanged. Prettier clean on every touched file (SQL migration files aren't Prettier-parseable — consistent with every other `.sql` file in this repo).

**New/extended this phase:**
- `shadow/repository.test.ts` (+3) — out-of-order protection at the in-memory layer: newer supersedes, older rejected, equal harmless.
- `shadow/supabase-repository.test.ts` (new, 11) — serialization round-trip, no-user-state, service-role write boundary, idempotent current-state upsert, out-of-order protection (newer/older/equal, genuinely exercised against a fake Postgrest client with real backing tables, not a call-log mock), idempotent material-history append + ordered read.
- `shadow/setup-state-shadow-service.test.ts` (+6) — adapter-vs-persistence failure-type separation, Phase 3 observability counter wiring (attempted/produced/equivalenceMatches/intentionallyExcludedLifecycleCount/reasonCodeCounts), out-of-order protection at the service layer (stale rejected with no history event, equal accepted).
- `shadow/isolation.test.ts` (+3, −1 obsolete) — the revised Phase 3 safety boundary (see §I).
- `background-orchestration/user-pipeline.test.ts` — 2 existing shadow-hook test literals updated to the extended `ShadowSetupStateGenerationResult` shape (behavior unchanged, still passing).

Every new test uses hand-built literals or a purpose-built fake client — no external provider call, no real network/DB connection appears in any test.

---

## M. Deployment status

**Migration:** applied to the linked remote Supabase project (§A/§J).

**Code:** committed locally only. Per this session's standing instructions (never push without explicit request), **nothing was pushed to any git remote and nothing was deployed**. The currently-running production deployment (Vercel, built from the last pushed commit, `8e77292`'s successors up to whatever was last pushed) does not contain this phase's code at all — it is still running Phase 2's code, which never imports or calls the shadow hook. This means:
- The applied migration is inert with respect to the currently-live application (an empty, unused pair of tables sitting in the schema — no running code path writes to or reads from them yet).
- Section §3.15's "post-activation smoke verification" genuinely cannot be performed yet, because activation (this commit reaching production) has not happened. This is the one Phase 3 spec item that is structurally deferred, not skipped — it requires (a) this commit being pushed/deployed, and (b) the feature flag being explicitly enabled by an operator, both of which are decisions outside this session's standing authorization.

**Next steps to actually see live shadow data (both require your explicit go-ahead):**
1. Push this commit (or merge to whatever branch triggers the Vercel deploy).
2. Once deployed, create+enable the `master_brain_shadow_setup_state` feature flag row via the admin Feature Flags panel (starts at 0% rollout by construction — flip `is_enabled` on, since this isn't a per-user rollout, on/off is the only meaningful state).
3. After the next `pg_cron` tick (≤5 min), verify `master_brain_shadow_setup_state` rows begin appearing.

---

## N. Real shadow data status

None yet — see §M. The system is now **safely capable** of collecting it the moment both deployment and flag-enablement happen, but zero rows exist today (verified: the table was empty immediately after migration apply, and nothing in the currently-deployed code path writes to it).

---

## O. Remaining risks

- **Deployment gap** (§M) — the built, tested capability isn't live until pushed+deployed+flag-enabled; none of those three happened this session by design (never push without being asked).
- **Equivalence self-check is a regression canary, not a live invariance proof** (§G) — it cannot organically mismatch under today's correct code. A cross-user/cross-tick real-data consistency check (comparing two independently-computed Signal→SetupState conversions for the same symbol) would be strictly more valuable and is a natural Phase 4 addition, not attempted here.
- **No near-miss/suppression tracking yet** (§H) — deliberately deferred rather than picking an arbitrary margin constant this phase.
- **No admin-visible counter/dashboard for shadow observability** (§F) — today's aggregate result object + structured logs are the "lightweight" version the spec asked for; a persisted counter (mirroring `increment_fmp_usage`'s pattern) is the natural next step if log-based observation proves insufficient once real volume exists.
- **`isSetupStateMaterialChange()`'s thresholds remain unvalidated against real data** (unchanged from Phase 2's own risk list) — `reasonCodeCounts` now exists specifically to start closing this gap once real shadow data accumulates.

---

## P. Phase 4 readiness

The natural next-smallest steps, none started here: (1) push + deploy this commit and enable the shadow flag so real data starts accumulating (an explicit, separate decision, not a code task); (2) once real `reasonCodeCounts`/`materialTransitions` data exists, revisit the material-change thresholds with an actual evidence base; (3) build the cross-user equivalence check described in §G/§O; (4) begin the genuine Personal/Global Opportunity engine Phase 2's own readiness section named, now that shadow `SetupState` observations will be real once activated.

---

**MASTER_BRAIN_PHASE_3_STATUS: READY**

Not merely because code compiles: the shadow system is fully built, tested (including genuine out-of-order/concurrency behavior against a real conditional-update code path, not just asserted), migration-validated and applied to the real linked project with live post-apply verification, flag-gated with an explicit, tested, closed-by-default kill switch, and failure-isolated at every layer with tests proving isolation at each layer independently — all without changing one byte of live decision behavior (§K, verified by identical build output) or requiring any push/deployment this session. The one genuinely open item (§M) is a deliberate, explicit deferral of an authorization decision (push + flag-enable), not an unresolved safety or correctness question.
