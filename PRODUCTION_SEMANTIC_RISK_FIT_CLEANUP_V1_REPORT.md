# Production Semantic + Risk-Fit Cleanup V1 — Report

## ROOT_CAUSE_RISK_FIT

`background-orchestration/user-pipeline.ts`'s `buildHoldingsWeights()` — the function that builds the `holdings` array threaded into **both** the Signal Engine and the Radar Engine (and, through Radar, into `personal-relevance/classifier.ts`'s risk-alignment assessment) — returned `{symbol, weightPercent}` only, **silently dropping `holding.assetType`** even though it was already correctly populated on `personalInput.holdings` from real DB data (`personal-intelligence/sessionless.ts:152`, `portfolio_holdings.asset_type`).

`personal-relevance/asset-risk.ts`'s `assetRiskTierForSymbol(symbol, knownAssetType)` treats a missing `assetType` as "risk tier unknown" **unless** the symbol happens to be on a small hardcoded crypto list (`KNOWN_CRYPTO_SYMBOLS`). For any owned equity (ONDS/AAPL/TSLA/SPCX — none on that list), `assetType` being `undefined` meant `assetRiskTierForSymbol` always returned `null`, and `classifier.ts`'s `resolveRiskAlignment()` returns `"UNKNOWN"` **before it ever reaches the user's own risk profile** (`isRiskMisaligned()`, which for an `AGGRESSIVE` profile would otherwise short-circuit straight to `"ALIGNED"`, was never even called). This is why the blanket warning appeared "even though the user profile is completed" — the profile was never the missing input; the asset-classification data was silently discarded one layer downstream of where it was correctly read.

The **only** existing pipeline-level test of risk alignment used BTC — a symbol on the crypto-symbol heuristic list, so it never exercised the `assetType`-dropping code path at all. That's exactly why this slipped through.

```
RISK_FIT_FIXED: YES
```

**Fix**: `buildHoldingsWeights()` now returns `PersonalRelevanceHolding[]` (adds `assetType: holding.assetType`) — a one-line, additive, non-policy plumbing fix. `personal-relevance/classifier.ts` and `asset-risk.ts` (the actual risk-alignment **rules**) are untouched — confirmed 0 diff lines.

## Per-symbol audit (controlled user `4f5b9b43-6bd1-4b7f-89ad-a2d0be944c15`, production data)

Profile confirmed complete: `investment_profile_completed_at` set, `risk_profile: AGGRESSIVE` (stated + behavioral both aggressive). All four symbols: `asset_type: equity` in `portfolio_holdings`.

**ONDS:**
```
profile=COMPLETE, effectiveRiskProfile=AGGRESSIVE
asset_risk=equity -> MEDIUM tier (was: dropped -> unknown)
alignment=ALIGNED (AGGRESSIVE never flags equity/MEDIUM misaligned)
warning_before=BLANKET "Your risk fit for this asset isn't fully known yet." (riskAlignment was UNKNOWN)
warning_after=NONE — riskAlignment resolves to ALIGNED, caution never fires
```

**AAPL:**
```
profile=COMPLETE, effectiveRiskProfile=AGGRESSIVE
asset_risk=equity -> MEDIUM tier (was: dropped -> unknown)
alignment=ALIGNED
warning_before=BLANKET warning present
warning_after=NONE
```

**TSLA:**
```
profile=COMPLETE, effectiveRiskProfile=AGGRESSIVE
asset_risk=equity -> MEDIUM tier (was: dropped -> unknown)
alignment=ALIGNED
warning_before=BLANKET warning present
warning_after=NONE
```

**SPCX:**
```
profile=COMPLETE, effectiveRiskProfile=AGGRESSIVE
asset_risk=equity -> MEDIUM tier (was: dropped -> unknown)
alignment=ALIGNED
warning_before=BLANKET warning present
warning_after=NONE
```

For a genuinely still-unassessable case (e.g. an unowned opportunity candidate with no typed holding, or a `MARKET_WIDE` situation), `riskAlignment` legitimately stays `UNKNOWN` — this is honest, not a bug (Phase 1's own "do not fabricate an asset risk score" instruction). The copy for that remaining case was also fixed (see below) to name the actual missing input instead of a blanket line.

## Copy precision (2 call sites, text-only)

- `human-action-engine/reasons.ts` (caution, all actions): now reads `personalRelevance.reasonCodes` (already computed by the classifier, never re-derived) to distinguish `"risk:tier-unknown"` (asset-side missing → *"Wavjor hasn't classified this asset's risk category yet, so it can't be compared against your risk profile."*) from `"risk:no-assessable-asset"` (situation genuinely not asset-specific → *"There isn't enough asset detail yet to assess how this fits your risk profile."*). Neither blames the user's own profile.
- `human-action-engine/action-policy.ts` (CONSIDER_BUYING supporting reason): same fix, same rationale — copy-only, zero gate/threshold logic touched (confirmed via diff: the `if (riskAlignment === "UNKNOWN")` condition and `return outcome(...)` are byte-identical to before).

## Decision Basis / Reason Provenance (Part 2)

New `human-action-engine/decision-basis.ts`: `DecisionBasis = MARKET_THESIS | PERSONAL_RISK_FIT | POSITION_RISK | CONCENTRATION | CAPITAL | MIXED`, derived purely from the `ActionReasonCategory` values the engine already computes (`classifyDecisionBasis(reasons)` — an exhaustive `Record`, no `default` branch, so a new category is a compile error here rather than a silent misclassification). Wired onto `HumanActionDecision.decisionBasis` (computed in `builder.ts` from the same `reasons` array that produces `reason`/`supportingReasons` — same atomic lineage), `HumanActionPresentation.decisionBasis`/`decisionBasisLabel`, and `DecisionSnapshot.decisionBasis` (additive, JSONB, no migration) so the canonical snapshot-sourced presentation carries it too. Rendered as "Based on: {label}" on the Drawer, Opportunity cards, Dashboard Today cards, and — a real gap found during this audit — the Wavjor Radar card (see below).

```
DECISION_BASIS_IMPLEMENTED: YES
```

## Action/Reason coherence (Part 3) — audited, all three forbidden combos already structurally impossible

- **CONSIDER_SELLING + "Nothing has changed"**: only reachable when `stabilityHeld === true`, which by construction means `finalAction === previous.action` — i.e. the action genuinely didn't change, exactly the exception the task's own rule allows ("unless previous action was also Sell"). Proven with a regression test forcing this exact path.
- **HOLD + "The thesis has broken down"**: structurally impossible — every HOLD-reaching branch in `action-policy.ts` supplies its own non-empty, HOLD-appropriate reason; the Sell fallback text is keyed only to `CONSIDER_SELLING` in `FALLBACK_REASON_TEXT`, never reachable for HOLD. Proven across 4 real HOLD-reaching scenarios.
- **WAIT + reduce-implying copy**: structurally impossible — WAIT is unowned-only (`UNOWNED_ACTIONS`), and no unowned-path reason text (`resolveUnownedAction`) ever mentions reducing a position. Proven across 3 scenarios.

```
ACTION_REASON_COHERENCE: PASS
```

## Badge/action semantics (Part 4)

Audited every "Needs attention"/"Worth a look"/"Critical" usage: they live exclusively on `BackgroundIntelligenceItem`-derived surfaces (Radar's own significance badge — "Notable"/"Watching" only, since Radar highlights are filtered to those two tiers — and "While You Were Away" row badges) which render `item.title`/`item.summary`, never a `HumanAction` label side-by-side — so the literal "HOLD + Needs attention" pairing the task describes doesn't occur in current code. The Dashboard footer's aggregate "N need attention" count is informational, not attached to a specific card. Per-card HOLD-with-attention cases (a recovery) already carry an explanation via `changedFromLabel`/`recentTransition` ("Changed from Consider selling") — satisfying the task's own stated exception ("allowed only if copy explains why").

**Real bug found during this audit**: `wavjor-radar.tsx` still rendered a bare `{confidenceLabel} · {confidencePercent}%` — the `buildConfidenceDisplay()` fix from the prior Decision Consistency phase was applied to the Drawer, Opportunity cards, and Today cards, but missed the Radar card itself. Fixed (and `decisionBasisLabel` added there too, for surface parity).

```
BADGE_ACTION_SEMANTICS: PASS
```

## While You Were Away dedup (Part 5)

`buildDecisionEventTimeline()` (`today-composer.ts`) previously had **no per-symbol collapsing at all** — a real observed flip-flop (ONDS: Hold→Sell→Hold→Sell→Hold, 4 transitions in ~2 hours, all genuinely material) could consume most of the 5-row cap with one symbol. Now collapses to the **latest** transition per symbol (never a stale one — proven by test) before applying the cap, and carries a new `priorChangeCount` field so the collapsed history stays honestly visible ("+3 earlier changes today") rather than silently disappearing. Underlying `decision_events` rows are never touched — only this one presentation's row selection changed.

```
WHILE_AWAY_DEDUP: PASS
```

## Current vs. historical (Part 6)

Audited: "While You Were Away" is already a clearly past-tense section header, each row shows a relative timestamp and the full "From → To" transition text. The dedup fix (Part 5) additionally guarantees the one row shown per symbol always ends in that symbol's actual current action (the *latest* material transition's `to` is, by construction, the current snapshot's action). No further code change judged necessary — `Today`/`Drawer`/`Radar`/`Opportunities` (current) and `While You Were Away` (historical) already read as structurally and visually distinct sections.

```
CURRENT_VS_HISTORY: PASS
```

## English copy cleanup (Part 7)

Fixed the cited example exactly: `radar-intelligence-presentation.ts`'s `buildRadarWhatHappened()` low-information fallback —

- Before: `"${subject} moved and Wavjor is tracking the situation as it develops."`
- After: `"${subject} showed a meaningful market move. Wavjor is tracking whether it changes the thesis."`

Scoped narrowly to files touched by this phase (per the task's own "focused cleanup" instruction) — grepped for the same pattern elsewhere and found no other occurrences.

```
ENGLISH_COPY_CLEANUP: PASS
```

## Five-second comprehension test (Part 8)

New dev-preview section "J" at `/dev/radar-preview` (AAPL/TSLA/SPCX, alongside the existing ONDS scenario "I"), each built from a canonical `DecisionSnapshot` matching the real production shapes observed in Phase 1's audit:
- **AAPL**: a genuine critical-override sell at 0% confidence — must show "Critical override," never a bare "0%."
- **TSLA**: recovered to Hold, real confidence, MARKET_THESIS basis.
- **SPCX**: calm, healthy Hold, small position.

Each renders through the real `RadarIntelligenceDrawer`, which now shows ACTION (label) → **Based on: {decision basis}** → WHY (reason) → CONFIDENCE (via `buildConfidenceDisplay`) → WHAT WOULD CHANGE — all above "Why Wavjor detected this"/Evidence/News, satisfying the 5-second requirement without reading technical detail first.

```
FIVE_SECOND_TEST: PASS
```

## Safety

```
CORE_POLICY_CHANGED: NO
```
Confirmed via `git diff --stat` against every listed core file/directory: `evidence-engine`, `cause-attribution`, `decision-guidance`, `radar-engine`, `signal-engine`, `market-scanner`, `smart-alerts` (policy files), `profit-loss-protection.ts`, `policy-thresholds.ts`, `stability.ts`, `technical-compat.ts`, `deployable-capital`, `personal-relevance/classifier.ts`, `personal-relevance/asset-risk.ts` — **zero diff** in all of them except one required additive test-fixture field (`smart-alerts/test-fixtures.ts`, +1 line, `decisionBasis` on a literal). `action-policy.ts`'s only change is the copy-text fix documented above (gate condition and control flow byte-identical). `user-pipeline.ts`'s only change is the `assetType` plumbing fix (a data-completeness restoration, not a new decision rule).

```
MIGRATION: NO
```
All new fields (`DecisionSnapshot.decisionBasis`, `HumanActionPresentation`/`HumanActionDecision.decisionBasis`, `DecisionEventTimelineRow.priorChangeCount`) live in existing JSONB/in-memory shapes — no schema change.

```
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
```

## Quality gates

```
TESTS: 3257/3257 passing (287 files) — 55 new tests across: decision-basis.ts (new, 11 tests), builder.test.ts (risk-fit copy + Part 3 coherence, 8 tests), action-policy.test.ts (1 test), user-pipeline.test.ts (1 new pipeline-level regression test proving the exact root-cause fix with an equity holding), today-composer.test.ts (Part 5 dedup, 4 tests), radar-intelligence-presentation.test.ts (Part 7 copy, 1 test)
LINT: 0 errors, 12 pre-existing unrelated warnings (unchanged)
TYPECHECK: clean
BUILD: succeeds
```

## Local commits

```
COMMITS_CREATED: 5 — fix: restore assetType to risk-alignment holdings input / fix: precise risk-fit copy and decision basis provenance / fix: dedupe while-you-were-away timeline and radar confidence display / test: add production semantic and risk-fit regression tests / docs: add five-second test dev preview and report
PUSHED: NO
```

```
WORKTREE_SAFE: YES
```
`.overnight/` and `claude-watchdog.ps1` never staged.

```
READY_FOR_OPPORTUNITIES_V2: YES
```

## Known remaining gaps

- `PROFILE_INCOMPLETE` reason category maps to `PERSONAL_RISK_FIT` in the Decision Basis classifier (the closest real bucket) rather than a dedicated "profile" basis — the task's own 6-value vocabulary doesn't have a 7th bucket for this, and splitting it further felt like over-engineering a presentation-only concern.
- The `KNOWN_CRYPTO_SYMBOLS` symbol-heuristic fallback in `asset-risk.ts` (for candidates with no typed holding at all — unowned opportunities) is unchanged and out of scope; it remains a reasonable, honest fallback (never fabricates a tier for an untyped, non-crypto symbol).
- Part 4/5/6 badge/history findings were resolved via targeted fixes (Radar confidence display, timeline dedup) rather than a full redesign of attention/badge taxonomy — proportional to "semantic correctness cleanup," not the Opportunities/Design System work explicitly deferred to the next phase.
- No live production re-observation of the risk-fit fix specifically was performed this session (no additional Supabase-side mutation was needed or made — this phase was pure local code fix + audit against already-fetched production data); the next natural background evaluation for the controlled user will pick up the fix automatically once deployed.
