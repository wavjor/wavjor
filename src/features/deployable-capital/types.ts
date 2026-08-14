/**
 * Cash / Deployable Capital V1 — the canonical, honest answer to "how much
 * capital does this user actually have available for a new position right
 * now," kept strictly distinct from `DecisionUserProfile.capitalContext`
 * (a privacy-preserving BAND like "$25k-$50k," never an exact figure — see
 * that type's own doc comment). This is the ONE new numeric-capital
 * contract this phase adds; nothing else in the codebase should read a
 * dollar "available to invest" figure from anywhere else.
 *
 * CORE PRINCIPLE (see this feature's final report): INVESTABLE CAPITAL !=
 * DEPLOYABLE CAPITAL. A broad profile range is financial-planning context;
 * this contract only ever reflects an EXPLICIT, user-owned figure (or a
 * connected source this codebase doesn't have yet — Phase 5's
 * `BROKER_SYNC`/`PORTFOLIO_SYNC` source types exist in the vocabulary for a
 * future phase but are never assigned by `builder.ts` today).
 */

/**
 * KNOWN: a real, current (non-stale) deployable-capital figure exists.
 * PARTIAL: the user entered SOME capital field (e.g. only reserved cash,
 *   without a total) that cannot be safely turned into a deployable figure —
 *   never guessed at (Phase 3/41).
 * UNKNOWN: no capital data at all — the honest default, not zero.
 * STALE: a real figure exists but hasn't been updated recently enough to
 *   trust at full confidence (Phase 9) — the number itself is NEVER
 *   auto-zeroed, only the top-level status/confidence degrades.
 */
export type DeployableCapitalStatus = "KNOWN" | "PARTIAL" | "UNKNOWN" | "STALE";

/**
 * Phase 5 — `BROKER_SYNC`/`PORTFOLIO_SYNC` are real vocabulary for a future
 * connected-account phase; this codebase has no trustworthy write path for
 * either today (see the final report's Phase 1 audit: `portfolios.cash_balance`
 * is real but has zero write path, so it is never treated as this source).
 * `builder.ts` in V1 only ever assigns `USER_ENTERED`, `DERIVED_PARTIAL`, or
 * `UNKNOWN`.
 */
export type DeployableCapitalSourceType =
  | "USER_ENTERED"
  | "BROKER_SYNC"
  | "PORTFOLIO_SYNC"
  | "DERIVED_PARTIAL"
  | "UNKNOWN";

export type DeployableCapitalFreshness = "FRESH" | "AGING" | "STALE";

export type DeployableCapitalSourceConfidence = "HIGH" | "MEDIUM" | "LOW";

/** Phase 34 — deliberately small (Phase 34: "do not create excessive taxonomy"). Never contains a dollar amount (Phase 38/59). */
export type DeployableCapitalReasonCode =
  | "explicit-amount"
  | "derived-from-total-minus-reserved"
  | "partial-capital-fields"
  | "no-capital-data"
  | "capital-context-stale";

/**
 * Phase 4 — the canonical, normalized contract. Deliberately does NOT
 * duplicate `monthlyContributionRange`/`investableCapitalRange` (Phase 22/23
 * — those stay only on `DecisionUserProfile.capitalContext`, unchanged, so
 * there is never a second, potentially-divergent copy of profile-range
 * context living here).
 */
export type DeployableCapitalContext = {
  status: DeployableCapitalStatus;
  /** Raw user-entered total cash, if given. Independent of `deployableCapital` — never assume `totalCash === deployableCapital`. */
  totalCash: number | null;
  /** Cash the user explicitly wants to keep out of new positions. */
  reservedCash: number | null;
  /** The one figure Human Action feasibility checks read. `null` whenever `status` is `UNKNOWN`/`PARTIAL` — NEVER defaulted to 0 (Phase 41). */
  deployableCapital: number | null;
  source: DeployableCapitalSourceType;
  sourceConfidence: DeployableCapitalSourceConfidence;
  /** `null` when no user-entered timestamp exists yet. */
  updatedAt: string | null;
  /** Always `"USD"` in V1 — no FX-converted cash concept yet (Phase 10). */
  currency: string;
  freshness: DeployableCapitalFreshness;
  reasonCodes: DeployableCapitalReasonCode[];
  version: number;
};
