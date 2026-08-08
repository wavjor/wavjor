---
name: wavjor-phase
description: Autonomous workflow for implementing a numbered Wavjor phase (e.g. "Phase 5D — News to FinancialEvent") end to end on this repo, enforcing Wavjor's git/safety/navigation/testing/architecture defaults. Use whenever the user asks to implement, build, continue, or resume a Wavjor phase, or invokes /wavjor-phase directly.
---

# Wavjor Phase Workflow

This skill encodes the standing operating defaults for implementing a phase of
Wavjor (the AI-powered trading/investment analytics platform in this repo).
Treat everything below as durable instructions for the current task, in
addition to — never in place of — `CLAUDE.md` at the repo root. If anything
here conflicts with an explicit instruction the user gives for this
invocation, the user's explicit instruction wins for this invocation only;
otherwise these defaults apply automatically, with no need to re-ask.

The phase spec/goal for this invocation is given as the skill's arguments
(`$ARGUMENTS`) or, if empty, whatever phase the user just described in the
conversation. If no phase is identifiable at all, stop and ask which phase to
work on rather than guessing.

## 0. Before starting

- Run `git status` and read it. If the working tree is not clean, stop and
  surface what's there before touching anything — it may be the user's
  in-progress work. Do not stash/discard it yourself without asking.
- Confirm you're on `main`. Work directly on `main` — never create a
  worktree, branch, or `git checkout -b` for this task.
- Skim the phase spec for STOP CONDITIONS / scope boundaries it defines
  itself; those are additive to section 4 below, never a replacement for it.

## 1. Repository navigation

- Use the `codebase-memory-mcp` MCP tools (`search_graph`, `search_code`,
  `get_code_snippet`, `trace_path`, `get_architecture`, `query_graph`) as the
  **primary** way to find functions, types, routes, and call chains — before
  falling back to Grep/Glob for text search or non-code files.
- Prefer targeted, scoped queries (a specific symbol, file pattern, or
  qualified name) over broad ones.
- Do **not** trigger a full repository scan or re-index
  (`index_repository`/`detect_changes`) unless the index is missing entirely
  or genuinely stale in a way that's blocking the task — check
  `index_status`/`list_projects` first rather than assuming.
- Once a file has been read, don't re-read it "just to check" — track what
  you already know from earlier tool output instead of re-fetching it.

## 2. Fast mode (implementation loop)

- While implementing, run only the **targeted** tests for the module(s) you
  just touched (e.g. `pnpm exec vitest run path/to/file.test.ts`). Do not run
  the full suite on every edit.
- Run the **full** validation checkpoint exactly once, near the end, after
  implementation is functionally complete:
  ```
  pnpm test
  pnpm typecheck
  pnpm lint
  pnpm build
  ```
  plus a formatting check scoped to the files you touched (e.g.
  `pnpm exec prettier --check <touched files>`), not `pnpm format:check` over
  the whole repo unless something there also changed.
- If the checkpoint fails, fix and re-run only the failing piece(s) — don't
  re-run the entire checkpoint from scratch unless the fix could plausibly
  have broken something else already-passing.

## 3. Wavjor architecture rules

These are standing invariants of this codebase, not phase-specific
suggestions — hold them regardless of what an individual phase spec does or
doesn't restate:

- **Frozen engines stay frozen.** Don't modify a frozen engine/module unless
  the phase spec explicitly calls for additive integration with it. Extend
  additively (new fields, new optional consumers) rather than changing
  existing shapes/behavior wherever possible.
- **AI never calculates financial metrics.** Deterministic code computes
  every number; an `AiProvider` may explain a fact, never produce or alter
  one. Don't introduce a new AI call unless the phase explicitly asks for
  one — and per `CLAUDE.md`, `features/ai-analysis/` is the only place an
  AI provider is ever called from.
- **Personalization changes relevance, never truth.** Whether a user holds
  or watches an affected asset may change how relevant something is to them;
  it must never change the underlying fact, classification, materiality, or
  confidence itself. Keep relevance/personalization metadata in its own
  field, computed from separate inputs, never folded into the truth
  computation.
- **Missing data stays missing.** A value this run can't honestly support is
  `null`/absent/empty — never a fabricated, guessed, or interpolated
  substitute. Uncertainty (`UNKNOWN`, `LOW confidence`, `INSUFFICIENT`) is
  always preferable to false certainty.
- **Trust and provenance are mandatory.** Every fact/evidence item that
  crosses a real-vs-mock boundary carries explicit, honestly-derived
  provenance (reuse this codebase's existing vocabulary —
  `SourceProvenanceStatus`, `isSimulated`, `isMock` — rather than inventing a
  parallel one). Simulated/mock data must never be silently promoted into
  something presented as real/live.
- **Fetch once → normalize/build once → downstream systems reuse.** A given
  request performs each real I/O call at most once; every consumer
  (evaluator, Brain stage, UI) reads the same already-computed result.
  Individual evaluators/consumers must never make their own provider/API
  calls or re-derive a fact independently.
- **Raw provider payloads stop at the adapter/normalization boundary.**
  Nothing past that boundary (feature logic, evaluators, contracts) ever
  sees a raw third-party response shape directly.
- **Prefer provider-neutral contracts.** New types/contracts should describe
  the domain concept (a fact, an event, a signal), not one specific
  provider's schema — so swapping or adding a provider later doesn't ripple
  through consumers.
- **Don't redesign UI** unless the phase explicitly asks for UI work.
- **Don't auto-trigger Research/Reasoning/AI.** A new phase may produce data
  those systems could later consume, but must not itself call into them
  unless explicitly required.
- **Keep cost/API-call count bounded, and report it.** Any new code path
  that can call an external provider must have an explicit, deterministic
  cap on worst-case calls per request, and that cap belongs in the final
  report (section 6).

## 4. Safety — never do these without explicit approval

- No destructive git operations: no `git push --force`, `reset --hard`,
  `checkout --`/`restore` over uncommitted work, `clean -f`, branch
  deletion, or interactive rebase. Never skip hooks (`--no-verify`) or
  bypass signing.
- No production or shared Supabase changes (schema migrations, RLS
  policies, service-role writes against the linked project) without
  explicit approval for that specific change.
- Never request, generate, or hardcode a secret/API key unless the task
  genuinely requires one to proceed — and even then, ask rather than
  fabricate or guess one.
- No new package installs (`pnpm add`/`pnpm install <pkg>`) without
  approval — implement with what's already a dependency wherever possible.
- No paid-provider or product decision (choosing/activating a commercial
  API, upgrading a plan) made unilaterally — implement everything that
  doesn't require the decision, and flag the decision itself as deferred.
- **Never push** to any remote unless explicitly requested for this
  invocation.

## 5. Stop and ask, rather than proceed, when you hit any of

- A destructive operation looks like the only way forward.
- The task would require a production/shared Supabase modification.
- A secret or API key is genuinely required.
- A paid provider/product decision is required to continue.
- You find unrelated working-tree changes you didn't make (uncommitted
  work, unfamiliar files/branches) — investigate, don't overwrite.
- The phase spec conflicts with itself or with a frozen invariant in a way
  that can't be resolved by a reasonable, narrow judgment call.
- There's a meaningful risk of losing existing work.

When none of these apply, keep going autonomously — don't pause for
"should I proceed?"-style confirmations on ordinary, reversible
implementation steps.

## 6. Before committing

- Re-run `git status` and read the full `git diff` (not just the stat) for
  everything about to be staged. Confirm nothing unrelated crept in and
  nothing looks like it could be a secret.
- Stage only the files genuinely part of this phase's work.
- Commit locally only **after** the full validation checkpoint (section 2)
  has passed. Use a plain, conventional commit message
  (`feat: ...`/`fix: ...`) describing what the phase added — no
  `--no-verify`, no amending existing commits.
- **Do not push** unless the user explicitly asks for it in this
  conversation.

## 7. Final report

Every invocation of this skill ends with a report covering, in this order —
omit a line only when it's genuinely not applicable, and say so explicitly
rather than skipping it silently:

1. **Status** — COMPLETE / PARTIAL / NOT COMPLETE, and why if not COMPLETE.
2. **Files added/changed.**
3. **Architecture/contracts added or changed** — new types, new modules,
   changed shapes.
4. **Integrations** — what now consumes/produces this phase's output, and
   what deliberately does not yet.
5. **API/provider impact** — any new external calls introduced.
6. **Worst-case provider call count** per request, where relevant, and how
   it's bounded.
7. **Caching/performance impact.**
8. **LLM usage** — YES/NO, and where, if any.
9. **Tests added** — files and what they cover.
10. **Targeted validation** run during implementation.
11. **Full checkpoint result** — `pnpm test` / `typecheck` / `lint` /
    `build` / format check, pass/fail for each.
12. **Git status** — clean/dirty, branch, ahead/behind.
13. **Commit hash and message**, if one was made (never claim a commit that
    didn't happen).
14. **Blockers** — anything that stopped work per section 5.
15. **Explicit deferrals** — scope intentionally left out per section 3/4,
    and the smallest next decision needed to unblock each.
16. **Freeze eligibility** — whether this phase's output is stable/isolated
    enough to freeze before the next phase begins.
