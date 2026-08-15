/**
 * Account Deletion V1 (Pre-Phase-31 completion pass) — pure decision logic,
 * zero I/O, fully testable without a database. `repository.ts` does the
 * actual Supabase reads/writes; `actions.ts` wires session/admin auth on
 * top of both.
 *
 * POLICY (given explicitly by the task that authored this feature, not
 * invented here): a 30-day grace period between request and eligibility
 * for cleanup. The cleanup job itself is deliberately NOT auto-scheduled
 * (no new pg_cron job, no wiring into the existing background-orchestration
 * runner) — it's an admin-triggered action
 * (`runAccountDeletionCleanup()`/`actions.ts`), the same "build the
 * correct, safe mechanism but don't silently start running new unattended
 * automation against production" discipline this pass also applies to
 * Phase 27's regime snapshots. Actually calling `auth.admin.deleteUser()`
 * relies on this schema's OWN pre-existing `on delete cascade` chain
 * (every user-owned table already references `profiles(id) on delete
 * cascade`, which references `auth.users(id) on delete cascade`) to
 * atomically remove every table this user owns — never a hand-rolled
 * second deletion path that could drift out of sync as new tables are
 * added.
 */

export const GRACE_PERIOD_DAYS = 30;

export function computeDeletionEffectiveAt(requestedAt: string): string {
  const requestedMs = Date.parse(requestedAt);
  return new Date(requestedMs + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** Case-insensitive, trimmed — matches how Supabase itself normalizes email on signup. */
export function isConfirmationEmailValid(confirmEmail: string, realEmail: string): boolean {
  return confirmEmail.trim().toLowerCase() === realEmail.trim().toLowerCase();
}

/** `true` only once the grace period has genuinely elapsed relative to `now` — never eligible early, regardless of what the cleanup job's caller might pass. */
export function isEligibleForCleanup(effectiveAt: string, now: string): boolean {
  return Date.parse(now) >= Date.parse(effectiveAt);
}
