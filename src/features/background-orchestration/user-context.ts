import "server-only";
import {
  isValidUserId,
  listTrackedSymbolsForUser,
  loadPersonalSummaryInputForUser,
  userProfileExists,
  type TrustedSupabaseClient,
} from "@/features/personal-intelligence/sessionless";
import { loadActiveAlertRuleFactsForUser } from "@/features/intelligence-engine/alert-rule-facts";
import type { AlertRuleFact } from "@/features/intelligence-engine/fact-builder";
import type {
  PersonalSummaryInput,
  TrustedUserAccess,
} from "@/features/personal-intelligence/types";
import type { OrchestrationFailure } from "@/features/background-orchestration/types";

/**
 * Background User Pipeline Wiring — the trusted, sessionless "load one
 * specific user's full evaluation context" step. Composes the shared
 * sessionless cores (`personal-intelligence/sessionless.ts`,
 * `intelligence-engine/alert-rule-facts.ts`) — it never re-implements a
 * portfolio/watchlist/alert query of its own.
 *
 * Failure semantics are typed and deterministic (never thrown across the
 * orchestration boundary):
 * - malformed userId            → NON_RETRYABLE `invalid-input:user-id`
 * - user genuinely nonexistent  → NON_RETRYABLE `invalid-input:user-not-found`
 *   (a deleted user must not retry forever)
 * - existence check unreachable → RETRYABLE `upstream-unavailable:user-directory`
 *   (an outage is never misread as a deleted user)
 * - context queries failing     → RETRYABLE `upstream-unavailable:user-context`
 *   (temporarily unavailable context is never misread as an empty portfolio)
 * Empty portfolio/watchlist are VALID successful results, not failures.
 */

export type BackgroundUserContext = {
  userId: string;
  personalInput: PersonalSummaryInput;
  activeAlertRules: AlertRuleFact[];
  /** Passed through to `buildWavjorIntelligenceContext` so the one session-bound read inside the fact builder runs as this user via the trusted client. */
  trustedAccess: TrustedUserAccess;
};

export type LoadBackgroundUserContextResult =
  { ok: true; context: BackgroundUserContext } | { ok: false; failure: OrchestrationFailure };

export async function loadBackgroundUserContext(
  userId: string | null,
  client: TrustedSupabaseClient,
): Promise<LoadBackgroundUserContextResult> {
  if (!userId || !isValidUserId(userId)) {
    return {
      ok: false,
      failure: { classification: "NON_RETRYABLE", reasonCode: "invalid-input:user-id" },
    };
  }

  let exists: boolean;
  try {
    exists = await userProfileExists(userId, client);
  } catch {
    return {
      ok: false,
      failure: { classification: "RETRYABLE", reasonCode: "upstream-unavailable:user-directory" },
    };
  }
  if (!exists) {
    return {
      ok: false,
      failure: { classification: "NON_RETRYABLE", reasonCode: "invalid-input:user-not-found" },
    };
  }

  try {
    const [personalInput, activeAlertRules] = await Promise.all([
      loadPersonalSummaryInputForUser(userId, client),
      loadActiveAlertRuleFactsForUser(userId, client),
    ]);
    return {
      ok: true,
      context: {
        userId,
        personalInput,
        activeAlertRules,
        trustedAccess: { userId, client },
      },
    };
  } catch {
    return {
      ok: false,
      failure: { classification: "RETRYABLE", reasonCode: "upstream-unavailable:user-context" },
    };
  }
}

/**
 * Bootstrap scheduling's cheap symbols-only resolution — deliberately no
 * quotes, no re-pricing, no context build at schedule time. Same
 * deterministic user-existence semantics as `loadBackgroundUserContext`.
 */
export type BootstrapSymbolResolution =
  | { ok: true; symbols: string[] }
  | { ok: false; reason: "invalid-user-id" | "user-not-found" | "user-directory-unavailable" };

export async function resolveBootstrapSymbols(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<BootstrapSymbolResolution> {
  if (!isValidUserId(userId)) return { ok: false, reason: "invalid-user-id" };
  try {
    if (!(await userProfileExists(userId, client))) {
      return { ok: false, reason: "user-not-found" };
    }
    // Empty is valid: a brand-new user with no holdings/watchlist still
    // gets an initial prepared evaluation.
    return { ok: true, symbols: await listTrackedSymbolsForUser(userId, client) };
  } catch {
    return { ok: false, reason: "user-directory-unavailable" };
  }
}
