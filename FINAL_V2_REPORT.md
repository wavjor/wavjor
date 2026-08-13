MARKET_INTELLIGENCE_V2_COMPLETE:
YES for the core end-to-end loop: Phases 1-10 are complete and shipped, the
Global Scanner -> Radar bridge is complete and end-to-end tested (see
GLOBAL_SCANNER_RADAR_BRIDGE below), and Phase 11's Dashboard surfaces
correctly render both portfolio/watchlist-origin AND discovery-origin
situations with zero source-specific code (proven, not assumed — see that
section). Not 100% feature-complete: a dedicated Discovery Feed
route/drawer, production scheduler wiring for the newly-bridged pipeline,
and honest thesis-transition wording in While You Were Away remain
explicit, documented deferrals (see PRODUCTION_ACTIONS_REQUIRED).

PHASE_1:
COMPLETE (prior session)

PHASE_2:
COMPLETE (prior session)

PHASE_3:
COMPLETE (prior session) — Cause Attribution, frozen.

PHASE_4:
COMPLETE (prior session) — Thesis Lifecycle, frozen.

PHASE_5:
COMPLETE — Personal Relevance (src/features/personal-relevance/). Risk
profile (CONSERVATIVE/BALANCED/AGGRESSIVE) and investment horizon
(SHORT_TERM/SWING/MEDIUM_TERM/LONG_TERM) persisted on user_settings
(local migration). Relevance classes
(DIRECTLY_AFFECTS_YOU/RELEVANT_TO_YOU/BROADER_OPPORTUNITY/MARKET_WIDE),
risk alignment, and horizon alignment computed deterministically and
attached to RadarSituation.personalRelevance via the same additive
layering pattern as cause/thesis. A misaligned opportunity is flagged,
never hidden (tested explicitly as "Scenario E").

PHASE_6:
COMPLETE — Setup Quality + Action Confidence + Decision Guidance
(src/features/decision-guidance/). Setup Quality is a hard-gated,
zero-personal-input score/band. Action Confidence combines Setup Quality
with Personal Relevance. Decision Guidance actions
(NO_ACTION/MONITOR/INVESTIGATE/WAIT_FOR_CONFIRMATION/REVIEW_POSITION/
REVIEW_RISK) never include BUY/SELL. Concentration risk or risk
misalignment on a HELD position always resolves to REVIEW_RISK
regardless of setup quality (tested as "Scenario B").

PHASE_7:
COMPLETE — Global Market Universe + Shared Scanner
(src/features/market-scanner/). Real pipeline: Market Universe -> Cheap
Pulse -> Candidate Filter -> Selective Enrichment -> Global Candidate
State, run ONCE per scan (O(global distinct symbols)), plus a separate
Personal Fast Lane that never scans the universe. Now connected to Radar
by the Final Bridge Phase — see GLOBAL_SCANNER_RADAR_BRIDGE below.

PHASE_8:
COMPLETE — Cross-Candidate Ranking + Discovery Feed
(src/features/discovery-feed/). Global rank reads only
decisionGuidance.setupQuality.score (unbiased by construction); personal
rank reads decisionGuidance.actionConfidence.score. Filter/sort/cursor
pagination with a uniform page-size cap, no per-category quota. Ranks
whatever RadarSituationRecords exist, which as of the Final Bridge Phase
now includes discovery-origin ones too.

PHASE_9:
COMPLETE — Evidence View + Notifications + Refresh. Evidence View
(src/features/evidence-view/) is a pure projection of already-computed
cause/thesis/decision-guidance fields — momentum/relative-strength/
volume/sector-proxy are real CauseDriver.rawMetricValue readings, null
when no such driver exists. Radar Notifications
(src/features/radar-notifications/) detect a fixed allowlist of
meaningful thesis-state transitions and REVIEW_RISK/REVIEW_POSITION
action changes, write into the EXISTING notifications table via a new
additive source_event_id dedup column (upsert-ignore). Refresh Policy
(src/features/refresh-policy/) is a narrow decision function with no
reference to the Global Scanner at all.

PHASE_10:
COMPLETE — Outcome Evaluation + Calibration
(src/features/outcome-evaluation/). EOD-close-only realized-return/
direction-outcome measurement against a thesis's real anchor point and
horizon window; MFE/MAE populated only once the real window has fully
elapsed. Calibration (MEASURE -> AGGREGATE -> REPORT) is purely
descriptive — it has no authority to retune a threshold, retrain
anything, or touch a live decision.

PHASE_11_DASHBOARD_INTEGRATION:
COMPLETE for the core requirement (a qualifying, never-held/-watched
symbol renders as a real Wavjor Radar card with thesis/cause/action
badges — proven end-to-end, see GLOBAL_SCANNER_RADAR_BRIDGE below).
Wavjor Radar shows a calm thesis-state + cause label, a real Decision
Guidance action as its CTA, and a "Not aligned with your risk profile"
note when flagged — sourced from six additive BackgroundIntelligenceItem
fields populated in presentation.ts's radarToBackgroundItem(), which is
fully source-agnostic (it reads RadarSituationRecord fields, never asks
"did this come from Fusion or the Scanner"). Because While You Were
Away/Wavjor Is Watching read the SAME radarToBackgroundItem() output
through the SAME classifyRadarAttention() gate, a discovery-origin
situation that earns NOTABLE/WATCHING attention is eligible for those
surfaces too, with no new code — the remaining gap there is narrower
than originally scoped (see below).

Remaining, explicitly deferred (not attempted this session):
- No dedicated "View all" / discovery route/drawer — Wavjor Radar still
  caps at 2 items (MAX_RADAR_ITEMS, a pre-existing, deliberately tested
  constant). All qualifying intelligence remains queryable via
  queryDiscoveryFeed() (Phase 8, now including discovery-origin
  situations), just not yet exposed through its own Dashboard affordance.
- While You Were Away's transition WORDING (e.g. "EARLY_SETUP ->
  CONFIRMING") still isn't rendered anywhere — this is a PRE-EXISTING
  limitation unrelated to the bridge: background-intelligence/service.ts
  only reads CURRENT persisted state, not the previous evaluation's
  thesis, for ANY situation (portfolio, watchlist, or discovery-origin
  alike). The CURRENT-state badge (already shown) is the honest version
  this session could ship without fabricating a "before" it doesn't have.
- No interactive/visual browser verification this session (no Chrome
  extension connected) — verification was `pnpm build` plus targeted unit/
  integration tests calling the real presentation-layer functions
  directly (classifyRadarAttention, radarToBackgroundItem,
  buildRadarCandidates), not a rendered screenshot.
- Mobile layout not separately verified (no new breakpoints introduced
  this session).
- Notifications/the bridge itself are not yet called from any production
  scheduler (see PRODUCTION_ACTIONS_REQUIRED) — this report describes
  what the code does when invoked, not what currently runs in production.

GLOBAL_MARKET_DISCOVERY:
RESOLVED — see GLOBAL_SCANNER_RADAR_BRIDGE below for the full writeup.
The two previously-separate halves (Global Scanner discovery,
personalization-given-a-RadarSituationRecord) are now connected by
features/discovery-bridge/, proven via two full end-to-end tests running
the real, unmocked, composed runRadarEngine() pipeline.

UNKNOWN_SYMBOL_DISCOVERY:
YES — end-to-end, from FMP's most-actives feed through to a rendered
Wavjor Radar card. See GLOBAL_SCANNER_RADAR_BRIDGE.

EARLY_SETUP:
YES — ThesisState vocabulary (frozen, prior session) now surfaced on
Wavjor Radar via THESIS_STATE_LABEL.

CAUSE_ATTRIBUTION:
YES (frozen, prior session). CAUSE_UNKNOWN never hidden — verified in
evidence-view/builder.test.ts and background-intelligence/presentation.test.ts.

THESIS_LIFECYCLE:
YES (frozen, prior session).

PERSONAL_RELEVANCE:
YES — src/features/personal-relevance/.

RISK_PROFILE:
YES — CONSERVATIVE/BALANCED/AGGRESSIVE, persisted, drives risk-alignment
classification and position-sizing ceilings.

INVESTMENT_HORIZON:
YES — SHORT_TERM/SWING/MEDIUM_TERM/LONG_TERM, compared against the
closest honestly-supported ThesisHorizon (never equated with intraday
data this app doesn't have).

SETUP_QUALITY:
YES — src/features/decision-guidance/setup-quality.ts.

ACTION_CONFIDENCE:
YES — src/features/decision-guidance/action-confidence.ts.

DECISION_GUIDANCE:
YES — NO_ACTION/MONITOR/INVESTIGATE/WAIT_FOR_CONFIRMATION/
REVIEW_POSITION/REVIEW_RISK. Never BUY/SELL.

BUY_SELL_STATUS:
DISABLED BY DESIGN. StrongActionEligibility never resolves ELIGIBLE in
this version — resolveStrongActionEligibility() (decision-guidance/decision.ts)
returns at best BLOCKED_POLICY, documented as deliberately unreachable
pending a genuine, currently-unresolved legal/product decision.

POSITION_SIZING:
DETERMINISTIC CEILING ONLY. A per-risk-profile max-position-weight
constant (never a "buy N shares" recommendation); POSITION_SIZE_UNAVAILABLE
when the setup fails its hard gate, the situation has no single
assessable asset, or no Personal Relevance layer ran.

CROSS_CANDIDATE_RANKING:
YES — src/features/discovery-feed/ranking.ts. Global rank provably
excludes personal input (same-score situations tie-break only on id,
never on relevance/risk, even when personal data differs sharply —
tested).

DISCOVERY_FEED:
YES (query layer) — src/features/discovery-feed/query.ts, now ranking
discovery-origin situations alongside portfolio/watchlist-origin ones.
No dedicated Dashboard UI surface for it yet (see PHASE_11 above) — Wavjor
Radar's top-2 view is not the same thing as browsing the full feed.

EVIDENCE_VIEW:
YES — src/features/evidence-view/. Not yet wired into a Dashboard
drawer/modal (existing intelligence-signal-drawer.tsx was not extended
in this pass — explicit deferral, not attempted due to time).

NOTIFICATIONS:
YES (detection + write path) — src/features/radar-notifications/. Not
yet called from any production surface (documented in its own service.ts
doc comment, same staging as several frozen engines before their first
wiring).

REFRESH_SEMANTICS:
YES (policy function only) — src/features/refresh-policy/. Not yet wired
to an actual Dashboard "Refresh" button (none was found needing this
wiring for the sections touched in Phase 11 — Wavjor Radar/While You Were
Away are server-rendered per page load, no client refresh action exists
today to attach this policy to).

OUTCOME_EVALUATION:
YES — src/features/outcome-evaluation/. EOD-only, never fabricates a
resolved result before the real window has elapsed.

CALIBRATION:
YES — MEASURE -> AGGREGATE -> REPORT, purely descriptive output.

DASHBOARD_INTEGRATION:
COMPLETE for the core requirement — see PHASE_11_DASHBOARD_INTEGRATION.

WHILE_YOU_WERE_AWAY:
COMPLETE for eligibility (a discovery-origin situation that earns
NOTABLE-or-above attention and is new-since-last-visit reaches this
surface exactly like any other situation — proven by shared-function
construction, not special-cased). The watermark/acknowledgement
correctness from the prior session is untouched. Transition WORDING
remains the one documented, pre-existing gap (see PHASE_11 above).

WAVJOR_RADAR:
COMPLETE — thesis/cause/action/risk-mismatch badges, now proven to render
correctly for discovery-origin (never held/watched) situations end-to-end,
not just unit-tested in isolation.

WAVJOR_IS_WATCHING:
COMPLETE for eligibility, same reasoning as While You Were Away — a
discovery-origin WATCHING-tier situation reaches this bucket through the
same shared classifyRadarAttention()/radarToBackgroundItem() path.

MOBILE:
NOT SEPARATELY VERIFIED. New text additions use the same responsive card
classes as the existing (already mobile-tested) component; no new
breakpoints introduced.

GLOBAL_USER_ISOLATION:
YES. global_candidates and outcome_evaluations are genuinely global/
shared tables with NO user_id column at all (by design — they hold
market facts, not personal data), read-only to any authenticated user,
write-only via the service-role client. personal-relevance/decision-
guidance never read another user's holdings/watchlist — every
personalization input is explicitly scoped through the caller
(radar-engine/service.ts's existing session-derived params), never
inferred or shared across users.

PROVIDER_LIMITATIONS:
- FMP: rate-limited during this session's local build/dev runs
  (provider-fallback logs throughout) — pre-existing, not caused by this
  work; the app's existing graceful-fallback discipline handled it as
  designed.
- Market Universe coverage is SUPPORTED only for us-stock (real
  most-actives); etf/crypto/commodity/bist are LIMITED (curated lists);
  forex/indices are UNAVAILABLE — no provider-backed universe list exists
  for those today, never faked.

DATA_LIMITATIONS:
- EOD-only price history throughout (Outcome Evaluation, Selective
  Enrichment) — no intraday data exists in this app; every phase that
  touches historical prices documents and respects this.
- RadarSituationRecord carries no assetClass field — personal-relevance's
  risk-tier classification falls back to a small, explicit crypto-ticker
  heuristic when no typed holding exists; genuinely unknown assets report
  RiskAlignment: "UNKNOWN", never guessed.

KNOWN_LIMITATIONS:
See PHASE_11_DASHBOARD_INTEGRATION above for the current, narrowed list
(discovery route/drawer, transition wording, no live browser check, mobile
not re-verified). Radar Notifications, Refresh Policy, and now the
Discovery Bridge itself are real, tested, unwired capabilities awaiting
their first production scheduler caller — same pattern this codebase
already uses for radar-engine/market-scanner (built, tested, staged, wired
later).

LOCAL_MIGRATIONS_CREATED:
- 20260813000000_personal_relevance_profile.sql (user_settings.risk_profile,
  investment_horizon)
- 20260813010000_market_scanner_persistence.sql (global_candidates)
- 20260813020000_notifications_source_event_dedup.sql (notifications.source_event_id)
- 20260813030000_outcome_evaluation_persistence.sql (outcome_evaluations)
All four are local-only, additive, RLS-protected where applicable, and
deliberately NOT applied to the shared Supabase project.

PRODUCTION_MIGRATIONS_REQUIRED:
The four migrations above, once reviewed and approved by the user —
applying them is what would let radar-engine/service.ts's Phase 5/6
passes, market-scanner, radar-notifications, and outcome-evaluation
actually persist in production instead of degrading to non-persisted/
in-memory-only runs.

PRODUCTION_ACTIONS_REQUIRED:
1. Review and apply the four migrations listed under
   LOCAL_MIGRATIONS_CREATED.
2. Wire runMarketScanner() (Phase 7) and runRadarEngine() (now with
   discoveryCandidates populated from the persisted global_candidates
   table) into background-orchestration's actual scheduled jobs, plus
   notifyRadarTransitions() and runOutcomeEvaluation() — all four are
   currently staged/tested but not called from any production
   scheduler, consistent with how radar-engine itself was staged before
   its first production wiring.
3. Extend background-intelligence/service.ts to also read the PREVIOUS
   persisted thesis state (not just current) so While You Were Away can
   honestly render real transition wording.
4. Build the Discovery Feed's Dashboard surface (a route or drawer) so
   "all qualifying intelligence remains accessible," not just the top 2
   on Wavjor Radar.
5. Wire Evidence View into the existing evidence/"Why?" drawer pattern.
6. The BUY/SELL policy decision itself (deliberately out of scope for
   this phase, per explicit instruction).

TEST_RESULT:
PASS — 2353 tests across 211 files (pnpm test).

LINT:
PASS — 0 errors, 12 warnings (all pre-existing or an established repo
pattern — underscore-prefixed intentionally-unused destructure vars;
none introduced by this session's logic).

TYPECHECK:
PASS — 0 errors (pnpm typecheck).

BUILD:
PASS — pnpm build succeeds; all 30 routes compile/prerender/generate.

COMMITS:
9 feature/doc commits across this session and this follow-up bridge phase,
all local, none pushed:
cc86158 feat: add personal relevance, risk profile, and investment horizon
03b8e91 feat: add setup quality, action confidence, and decision guidance
b17d138 feat: add global market universe and shared scanner
2c3acd7 feat: add cross-candidate ranking and discovery feed
4194057 feat: add evidence view, radar notifications, and refresh policy
486ccb8 feat: add outcome evaluation and calibration
dbebbe8 feat: surface thesis, cause, risk, and action on the Dashboard
a9d3314 docs: add Market Intelligence V2 final audit report
f7e77e7 feat: bridge global discoveries into radar situations

(each commit message documents its exact scope in full; git log --oneline
is the authoritative list.)

PUSH_PERFORMED:
NO

SAFE_FOR_NEXT_STAGE:
YES — working tree is clean (only the user's own pre-existing untracked
.overnight/ and claude-watchdog.ps1 remain, both unrelated to this work
and left untouched), every commit passed the full checkpoint
(test/typecheck/lint/build) before being made, and no production system
was touched.

RECOMMENDED_NEXT_STAGE:
Production scheduler wiring (item 2 under PRODUCTION_ACTIONS_REQUIRED) —
the domain-layer bridge is complete and end-to-end tested, so the highest-
value remaining work is making it actually run: apply the four local
migrations, then wire runMarketScanner() and the now-discovery-aware
runRadarEngine() into background-orchestration's scheduled jobs. Everything
else in this report (Discovery Feed route, transition wording, Evidence
View drawer wiring) is independently schedulable, lower-risk UI/plumbing
work with no remaining architectural unknowns.

---

GLOBAL_SCANNER_RADAR_BRIDGE:

BRIDGE_COMPLETE:
YES.

UNKNOWN_SYMBOL_TO_RADAR:
YES. features/discovery-bridge/converter.ts converts a qualifying
GlobalCandidateState into a real FusedSituation + CauseAttributionResult;
features/discovery-bridge/service.ts merges the eligible set into
radar-engine/service.ts's existing input.situations/causeAttributions
arrays BEFORE evaluateRadarEngine() runs — the frozen pure engine itself
was never modified, only its caller's input assembly. Proven via
discovery-bridge/end-to-end.test.ts running the real, composed
runRadarEngine() (no mocked stages) end to end: an NVDA candidate never
held or watchlisted becomes a real, persisted RadarSituationRecord with
area OPPORTUNITY, thesis EARLY_SETUP, cause CAUSE_UNKNOWN (a single
non-catalyst MOMENTUM driver correctly never earns more, via the REAL
Cause Attribution engine's own gates — not reimplemented), and a
Decision Guidance action.

UNKNOWN_SYMBOL_TO_DASHBOARD:
YES. Proven, not assumed: the "Dashboard rendering readiness" test in
end-to-end.test.ts feeds the discovery-origin RadarSituationRecord
through the EXACT SAME classifyRadarAttention() / radarToBackgroundItem()
/ buildRadarCandidates() functions every portfolio/watchlist-origin
situation already goes through (Phase 11's badges, added earlier this
session) — no source-specific branch exists anywhere in that path. The
resulting RadarCandidate carries relevanceClass BROADER_OPPORTUNITY,
thesisLabel "Early setup", causeLabel "No verified cause found", and is
ready to render on Wavjor Radar.

GLOBAL_PERSONAL_DEDUP:
PASS. A symbol that is BOTH a real portfolio holding AND a Global Scanner
discovery candidate merges into exactly ONE RadarSituationRecord — for
free, via radar-engine/identity.ts's existing, unmodified
canonicalIdentityKey()/groupSituationsByIdentity() (ASSET_MOVE identity is
`asset-move:<SYMBOL>:<direction>`, so a discovery situation and a
portfolio-driven Fusion situation for the same real move always share one
identity). Proven in the Scenario B end-to-end test: a 42%-weight BTC
holding that also appears as a bullish global discovery produces exactly
one situation, stays relevance tier OWNED (never OPPORTUNITY),
personalRelevance.relevanceClass DIRECTLY_AFFECTS_YOU, and resolves
REVIEW_RISK — global truth (bullish) and personal action (review risk)
staying provably separate.

THESIS_HISTORY:
PASS. A discovery-origin situation accumulates radar_history events
exactly like any other — proven in the Scenario A end-to-end test
(historyEvents.length > 0 on first detection) and the identity-stability
test (a rescan with updated enrichment evolves the SAME radarSituationId,
never a duplicate row). No separate discovery-history mechanism exists;
none was needed.

WHILE_YOU_WERE_AWAY:
COMPLETE for eligibility (see PHASE_11_DASHBOARD_INTEGRATION above) —
PARTIAL only in the pre-existing, bridge-unrelated sense that transition
WORDING isn't rendered for any situation source yet.

WAVJOR_IS_WATCHING:
COMPLETE for eligibility, same reasoning and same shared-function proof.

DISCOVERY_ACCESS:
PARTIAL — Wavjor Radar (top 2, capped) works end-to-end for discovery-
origin situations; a dedicated "View all"/discovery route or drawer over
the full queryDiscoveryFeed() output does not exist yet (explicit
deferral, PRODUCTION_ACTIONS_REQUIRED item 4).

EVIDENCE_VIEW:
PASS. buildEvidenceView() (Phase 9) works unmodified on a discovery-origin
RadarSituationRecord — proven in the Scenario A end-to-end test
(view.causeClassification / view.thesisState both correctly populated).
Not yet wired into a Dashboard drawer/modal for ANY situation source (a
pre-existing Phase 9/11 deferral, not new to the bridge).

NOTIFICATIONS:
PASS (detection logic) — detectRadarTransitions() correctly evaluates a
discovery-origin situation exactly like any other (proven: a brand-new
EARLY_SETUP situation correctly produces zero notifications, matching the
existing meaningful-transition allowlist). Not yet wired to a production
scheduler for any situation source (pre-existing Phase 9 deferral).

OUTCOME_COMPATIBILITY:
PASS. evaluateOutcome() (Phase 10) accepts a discovery-origin thesis's
real symbol/anchorAt/horizon with zero special-casing — proven in the
Scenario A end-to-end test (correctly reports PENDING given genuinely
insufficient real closes, never a fabricated resolved result).

SCALE_MATERIALIZATION_POLICY:
Two bounded, deterministic eligibility paths (features/discovery-bridge/eligibility.ts),
unioned per user:
1. GLOBALLY EXCEPTIONAL — the top MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES
   (10) qualifying candidates by real movement magnitude, computed ONCE
   and identical for every user this run.
2. PERSONALLY RELEVANT — any qualifying candidate matching the calling
   user's own holdings/watchlist symbols, bounded by that user's own
   (inherently small) tracked-symbol count.
Worst case per user: 10 + |that user's own tracked symbols| — never
O(all candidates x all users). A merely-WATCHING (non-qualifying)
candidate is never materialized into Radar for anyone under either path;
it remains visible only via Discovery Feed. Tested explicitly (eligibility.test.ts
tests 1 and 9).

KNOWN_LIMITATIONS:
- The bridge itself is not yet called from any production scheduler —
  discoveryCandidates is an optional runRadarEngine() parameter a future
  background-orchestration job must populate from the persisted
  global_candidates table.
- Discovery situations are always ASSET_MOVE / single-symbol — the bridge
  does not (and was not asked to) produce SECTOR_MOVE/MARKET_MOVE/
  MACRO_SHIFT discovery situations.
- scope is always honestly UNKNOWN on a discovery situation (no sector/
  market comparison exists in the Global Scanner pipeline) — this can
  never be COMPANY_SPECIFIC/SECTOR_LEVEL/MARKET_LEVEL until Selective
  Enrichment (Phase 7) is extended to compute one, a genuinely separate,
  larger scope of work than this bridge phase.
- A discovery candidate needs BOTH filter.qualifies AND real Selective
  Enrichment (enrichment.momentumPercent !== null) to become a situation
  at all — a cheap-pulse-only candidate is deliberately never
  materialized (too thin an evidence base for Cause Attribution/Thesis
  Lifecycle to say anything meaningful).

PHASE_11_DASHBOARD_INTEGRATION:
COMPLETE (core requirement) — see the top-level PHASE_11_DASHBOARD_INTEGRATION
section above for the full, current list of narrower remaining deferrals.

V2_END_TO_END_COMPLETE:
YES for the core loop this report set out to verify: GLOBAL UNIVERSE ->
SCANNER -> CANDIDATE -> SETUP QUALITY -> GLOBAL RANK -> PERSONAL RELEVANCE
-> BROADER_OPPORTUNITY -> ACTION CONFIDENCE -> DECISION GUIDANCE -> RADAR
MATERIALIZATION -> THESIS -> PERSISTENCE -> DASHBOARD RADAR -> EVIDENCE
VIEW -> HISTORY -> NOTIFICATION-ELIGIBLE -> OUTCOME-COMPATIBLE, proven by
two full end-to-end tests running the real, unmocked, composed engine —
not NO in the sense of "still broken," but not unconditional YES either:
production scheduler wiring, the Discovery Feed's own route, and
transition wording remain real, explicitly-listed, independently
schedulable follow-up work.
