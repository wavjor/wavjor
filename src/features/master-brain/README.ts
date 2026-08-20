/**
 * Wavjor Master Brain — canonical foundation (Phase 1).
 *
 * STATUS: INTERNAL / SHADOW ONLY. Nothing under `features/master-brain/` is
 * imported by any live page, background-orchestration job, or the current
 * production decision pipeline. See `shadow/mode.ts` and
 * `shadow/isolation.test.ts` for the enforced boundary.
 *
 * PURPOSE: one canonical vocabulary for the future Master Brain, so a
 * rebuild doesn't add a fourth meaning to names this codebase has already
 * overloaded (see `WAVJOR-BRAIN-REBUILD-IMPLEMENTATION-AUDIT.md` §1.3/§10.3
 * for the "Signal Engine" collision and the three incompatible "evidence
 * family" concepts this module deliberately does not repeat).
 *
 * LAYERS (each its own directory, each independently testable):
 * - `global/`     — GLOBAL INTELLIGENCE: market/sector/asset/setup/
 *                   opportunity state. MUST NOT depend on any user-owned
 *                   financial state (enforced in `global/types.ts` +
 *                   `shadow/isolation.test.ts`).
 * - `personal/`   — PERSONAL INTELLIGENCE: opportunity/portfolio/risk-
 *                   capital/final-decision state. MAY consume global state
 *                   plus real personal data. `FinalDecisionState` wraps the
 *                   EXISTING `HumanActionDecision` verbatim — it does not
 *                   redefine the action enum.
 * - `evidence/`   — the canonical Evidence contract, with semantic
 *                   category, provenance class, and dedup group kept as
 *                   three explicitly distinct types (never one overloaded
 *                   "evidence family").
 * - `freshness/`, `reliability/`, `provenance/`, `time/`, `versioning/`,
 *   `material-change/` — cross-cutting contracts every layer above can
 *   reuse, none of them touching any existing engine's internals.
 * - `adapters/`   — legacy → canonical mappers. Legacy production types
 *   (`WavjorSignal`, `DecisionGuidanceAction`, `HumanAction`, the three
 *   legacy evidence-family types) are read here and only here; nothing
 *   downstream of an adapter ever imports a legacy type directly.
 * - `shadow/`     — the one place a new Master Brain state could ever be
 *   persisted or compared against legacy output. Structurally isolated
 *   (own repository interface, own in-memory store, no shared contract
 *   with `decision-tracking`'s repository) so it can never be accidentally
 *   read as the live decision source.
 *
 * This phase does not implement Market/Asset/Setup-Quality/Opportunity-
 * Ranking/Portfolio-Decision/Risk-Capital engines, a new orchestrator, or
 * any production cutover. It proves domain boundaries and ships the
 * smallest working shadow example (global setup state) the Phase 0 audit
 * showed was actually safe to build.
 */
export const MASTER_BRAIN_FOUNDATION_PHASE = 1;
