# Analytics / Release Control V1 — Phase 18 Report

## Audit findings

Analytics: `@vercel/analytics` already wired in root layout, `TrafficAnalyticsCard` already on `/admin` (Phase 15's audit). No gap.

Release control: the feature-flag **engine** (`feature-flags/evaluator.ts`, `service.ts`, the real `feature_flags` table) was already fully built and already gating a real rollout (`market_intelligence_v2_discovery`) — but `feature-flags/keys.ts`'s own doc comment says outright that a flag key evaluates to disabled until "an operator explicitly creates+enables the row," and **there was no way to do that except direct SQL against production.** No admin UI existed to view, create, or edit a single flag row.

## Delivered

- `features/admin/data.ts` — `getFeatureFlags()`, read-only list of every `feature_flags` row.
- `features/admin/schema.ts` + `actions.ts` — `upsertFeatureFlagSchema` + `upsertFeatureFlag()`. Two-step create-or-update (existence check, then insert-or-update) rather than a single `.upsert()`, specifically so editing an existing flag never overwrites its real `created_by` with whoever last touched it — a real audit-trail regression a naive upsert would have introduced silently.
- `/admin/feature-flags` — new admin route + `FeatureFlagsPanel`: a create form (every new flag starts disabled at 0% rollout by construction — never created already live) and a list with an inline enable/disable switch and rollout-percentage input per flag. Added to `AdminShell`'s tab nav.

## Tests

+4 (`admin/feature-flags.test.ts`): row-shape mapping, insert-path sets `created_by`, update-path never touches `created_by`/`key`, and invalid input is rejected before ever reaching the database.

## Gates

- `tsc --noEmit`: clean.
- `eslint`: 0 new errors, 1 new pre-existing-style warning (unused mock param, same convention as existing test files).
- `vitest run`: 3423/3423 passed.
- `next build`: succeeds, 35 routes generated (added `/admin/feature-flags`).

## Status: PASS
