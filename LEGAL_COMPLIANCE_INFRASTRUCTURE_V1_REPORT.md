# Legal / Compliance Infrastructure V1 — Phase 19 Report

## Audit finding

Zero legal pages existed. The marketing footer already referenced "Privacy Policy" and "Terms of Service" but as dead `<span className="cursor-default">` text, not links — a real, visible broken-link bug.

## What was and wasn't built, and why

The *content* of a privacy policy and terms of service (what data is collected/retained/shared, liability limitations, arbitration/jurisdiction, acceptable use) is a legal-review decision, not an engineering one — doubly so for a product analyzing financial data. Fabricating that text and presenting it as Wavjor's actual policy would be actively misleading and a real liability/regulatory risk, not a shortcut. **STOP_CONDITION: LEGAL_REVIEW_REQUIRED.**

What's genuinely engineering, not legal judgment, and was built:
- `/privacy` and `/terms` — real, working pages (under the `(marketing)` route group) that honestly state the policy is being finalized ahead of launch, rather than presenting invented legal text as authoritative. The terms page keeps the one claim already made consistently everywhere else in this codebase (`ai-analysis/types.ts` et al.): nothing in Wavjor is financial advice.
- Wired the marketing footer's dead spans to real `<Link>`s pointing at both pages.

Also considered and explicitly deferred for the same reason (real policy/legal judgment required, not built): a cookie-consent banner (what counts as essential vs. non-essential in this jurisdiction, opt-in vs. opt-out default), and a signup-time "I agree to Terms" checkbox (hollow without real terms to point to).

## Gates

- `tsc --noEmit`: clean.
- `eslint`: 0 new errors/warnings (13 pre-existing, unrelated files).
- `vitest run`: 3423/3423 passed (no new tests — two static pages, no branchable logic).
- `next build`: succeeds, 37 routes generated (added `/privacy`, `/terms`).

## Status: PASS (actual policy content, cookie-consent banner, and signup consent checkbox all DEFERRED — LEGAL_REVIEW_REQUIRED)
