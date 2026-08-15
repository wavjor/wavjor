import type { UserLegalAcceptanceStatus } from "@/features/legal/types";

/**
 * Legal/Compliance Technical Completion (Pre-Phase-31 pass) — pure logic,
 * zero I/O. A version bump on `legal_documents` (an owner/counsel action,
 * via the admin write path) is what makes this return `true` for every
 * user who accepted the OLD version — the mechanism this task asked for
 * ("ability to require re-consent after version change"). Wiring an actual
 * blocking re-consent gate into middleware for existing sessions is
 * deliberately NOT done in this pass (see LEGAL_HANDOFF.md) — this
 * function is the real, tested building block a future pass would call.
 */
export function needsReconsent(status: UserLegalAcceptanceStatus): boolean {
  if (status.currentVersion === null) return false; // no version published yet — nothing to consent to
  if (status.acceptedVersion === null) return true; // never accepted anything
  return status.acceptedVersion !== status.currentVersion;
}
