# Legal Handoff — Wavjor

This document exists because the engineering side of "Legal/Compliance
Infrastructure" is now real and technically complete, but **no real legal
text has been written anywhere in this codebase** — every place a policy
would appear still shows an honest "pending counsel" placeholder. This file
is the exact list of what counsel needs to review or provide, and the exact
technical infrastructure already built to receive it.

## 1. Documents counsel must provide/review

1. **Privacy Policy** (`src/app/(marketing)/privacy/page.tsx`) — what data is
   collected, how it's used, who it's shared with (see the real data
   inventory in Section 3), user rights, contact address.
2. **Terms of Service** (`src/app/(marketing)/terms/page.tsx`) — acceptable
   use, account responsibilities, liability limitations, arbitration/
   jurisdiction, and the financial-guidance framing in Section 4.
3. **Cookie Policy / consent classification** — see Section 5 for the real,
   current cookie inventory (short — this app sets very few).

None of these have real body text yet. Publishing final copy is a content
change to the two page files above (or, once you want more editorial
control than a code review cycle allows, could move to the `legal_documents`
table's currently-unused capacity to hold more than a version pointer — not
built, deliberately, since storing legal prose in a DB row a non-lawyer
could edit via SQL would be worse than the status quo).

## 2. Versioning/acceptance infrastructure already built

- `legal_documents` (migration `20260815030000_legal_infrastructure_v1.sql`) —
  one row per `document_type` (`privacy`/`terms`/`cookies`), holding only a
  `version` label and `effective_date`. Editable from `/admin` (Overview
  page, "Legal document versions" card, super_admin only).
- `legal_acceptances` — append-only audit trail: `(user_id, document_type,
  version, accepted_at)`. Never updated or deleted once written.
- `needsReconsent()` (`src/features/legal/service.ts`) — real, tested
  function: `true` whenever a user's last-accepted version no longer
  matches the current one. **Not yet wired to a blocking UI** — bumping a
  document's version today makes existing users' status honestly show
  "Updated" in Settings (`/settings/profile`'s "Legal" card), but nothing
  currently forces a re-consent flow before they can keep using the app.
  Building that blocking gate (a middleware check + an interstitial page)
  is the natural next step once there's real content worth re-consenting
  users to — deliberately not built speculatively against a placeholder.
- Signup (`src/components/auth/signup-form.tsx`) — a required, never-
  pre-checked checkbox linking to the live `/privacy`/`/terms` pages;
  declining blocks signup client-side, and the server independently
  enforces it (`signupSchema`'s `acceptedLegalTerms: z.literal(true)`).
  Records acceptance of whatever version is live at signup time. **Google
  OAuth signup does not currently pass through this same consent-recording
  step** — a real, known gap (the OAuth callback route would need its own
  interstitial to close it; out of scope for this pass).

## 3. Data categories this product currently stores (for the Privacy Policy)

Derived from `src/features/settings/export.ts` (the same aggregate a user's
own "Download my data" button reads) plus the tables it doesn't yet cover:

- **Account**: email (via Supabase Auth), full name, avatar (not yet used —
  upload is "coming soon" in the UI), plan tier.
- **Portfolio**: portfolios, holdings (symbol, quantity, purchase price),
  cash balance.
- **Watchlist**: tracked symbols.
- **Alerts**: alert rules and delivered notifications.
- **Settings**: risk profile, investment horizon/goals, locale, timezone
  (client-side only), notification preferences.
- **AI usage**: chat conversations/messages (`ai_chat_conversations`/
  `ai_chat_messages`), credit balance/transaction history.
- **Research/decision history** (not currently user-exportable, exists for
  product functionality): `decision_snapshots`/`decision_events` (what
  Wavjor recommended and when), `radar_situations`/`radar_history`
  (market situations surfaced to this user), `outcome_evaluations` (global/
  cross-user — not tied to a single user's export at all).
- **Memory engine**: `memory_records`/`memory_access_log`/`memory_feedback`
  — Wavjor's own working memory about a user's context.

## 4. Financial-guidance framing that needs review

Wavjor's own repeated, code-level discipline (see `CLAUDE.md`'s description
of `features/ai-analysis/`): every AI-generated output is forbidden by
prompt *and* doc comment from implying a guaranteed outcome or emitting a
BUY/SELL/STRONG_BUY/STRONG_SELL instruction — the Human Action Engine's own
vocabulary is deliberately "Consider buying"/"Consider selling"/"Hold," never
an imperative. The Terms of Service placeholder already states "nothing in
Wavjor is financial advice." Counsel should review:
- Whether this framing is sufficient on its own, or needs a more formal
  disclaimer (e.g., "not a registered investment adviser," jurisdiction-
  specific language).
- Whether the "$5,000 Shadow Portfolio" (Phase 31, not yet started) changes
  this analysis — a feature that tracks a portfolio against Wavjor's own
  guidance is closer to a performance claim than pure informational content,
  and may need its own disclaimer treatment before it ships.

## 5. Cookie categories needing classification

The REAL, current inventory (grepped, not assumed) — this app sets very few
cookies:
1. **Supabase auth session cookies** (`sb-*-auth-token`, set by
   `@supabase/ssr`) — required for login to function at all; almost
   certainly "strictly necessary" and exempt from consent under most
   frameworks, but counsel should confirm for your target jurisdiction(s).
2. **`wavjor-locale`** (`src/i18n/locales.ts`) — a functional preference
   cookie (remembers language choice). Likely "functional," not "strictly
   necessary" — worth its own category.

No advertising/marketing/cross-site-tracking cookies exist. `@vercel/
analytics` is cookieless by design (confirmed via its own source — no
cookie is set for pageview counting). `next-themes`' theme preference uses
`localStorage`, not a cookie, so it isn't in scope for a cookie banner at
all (though may still be worth a line in the Privacy Policy's "local
storage" section, distinct from cookies).

Given only two cookies exist and one is unambiguously essential, a full
cookie-consent BANNER was judged out of scope for this pass — the
`legal_documents`/`legal_acceptances` schema already supports a `'cookies'`
document type if/when you decide a banner is warranted; building the banner
UI itself is a small, contained follow-up once you've decided its behavior
(opt-in vs. opt-out default, EU-only vs. global).

## 6. Account-deletion retention questions needing counsel decision

`features/account-deletion/` (Pre-Phase-31 completion pass) implements: a
user-initiated request, a 30-day grace period, cancel-any-time-before, then
an admin-triggered cleanup that deletes the underlying auth user (cascading
to every table that references it). Two real open questions, deliberately
NOT guessed at in the implementation:

1. **Does any category of this user's data need to be legally RETAINED past
   the deletion date** (e.g., a compliance/audit-trail requirement for
   financial-adjacent records)? V1's default behavior is "delete everything
   the cascade reaches" — if a real retention requirement exists, the
   cleanup job (`features/account-deletion/repository.ts`'s
   `runCleanupForDueUsers`) needs an explicit exemption added before it's
   used against a real user for the first time.
2. **Does `account_deletion_audit`** (the durable record of who requested/
   cancelled/completed a deletion, kept specifically so it survives the
   cascade it documents) **itself need a retention/purge policy?** It holds
   an email address indefinitely today. If your jurisdiction's data-
   minimization rules require purging this audit trail after some window,
   that window is a policy input this code doesn't currently have.
