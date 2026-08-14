-- Personal Investment Profile V2 — the decision-oriented user profile
-- foundation for the future Human Action Engine (Decision Guidance V2).
-- Purely additive: every new column is nullable (or has a safe, inert
-- default) so existing rows/users are completely unaffected until they
-- actually visit the new onboarding steps or Settings > Investment Profile.
--
-- `risk_profile`/`investment_horizon` (Market Intelligence V2 Phase 5) are
-- NOT duplicated here — they remain the single source of truth the
-- classifier/decision-guidance engines already read. This migration adds
-- the RAW behavioral inputs used to derive a trustworthy value for
-- `risk_profile` (see src/features/investment-profile/risk.ts) plus the
-- net-new preference fields (goal, activity style, capital context, loss
-- tolerance, profit protection, concentration comfort, liquidity need,
-- experience level, excluded asset classes) that have no existing column
-- at all. `investment_interests` (Phase onboarding) is reused as-is for
-- "preferred asset classes" rather than duplicated.

alter table public.user_settings
  add column investment_goal text
    check (investment_goal in ('CAPITAL_GROWTH', 'CAPITAL_PRESERVATION', 'INCOME', 'AGGRESSIVE_GROWTH', 'BALANCED')),
  add column investment_goal_secondary text
    check (investment_goal_secondary in ('CAPITAL_GROWTH', 'CAPITAL_PRESERVATION', 'INCOME', 'AGGRESSIVE_GROWTH', 'BALANCED')),
  add column stated_risk_label text
    check (stated_risk_label in ('CONSERVATIVE', 'BALANCED', 'AGGRESSIVE')),
  add column behavioral_risk_reaction text
    check (behavioral_risk_reaction in ('REDUCE_QUICKLY', 'WAIT', 'ADD_ON_WEAKNESS')),
  add column portfolio_decline_tolerance text
    check (portfolio_decline_tolerance in ('UNDER_5', '5_TO_10', '10_TO_20', '20_TO_30', 'OVER_30')),
  add column activity_style text
    check (activity_style in ('LOW_ACTIVITY', 'BALANCED_ACTIVITY', 'ACTIVE')),
  add column experience_level text
    check (experience_level in ('BEGINNER', 'INTERMEDIATE', 'EXPERIENCED')),
  add column investable_capital_range text
    check (investable_capital_range in ('UNDER_1K', '1K_5K', '5K_10K', '10K_25K', '25K_50K', '50K_100K', 'OVER_100K')),
  add column monthly_contribution_range text
    check (monthly_contribution_range in ('NONE', 'SMALL', 'MEDIUM', 'LARGE')),
  add column position_loss_tolerance text
    check (position_loss_tolerance in ('TOL_3', 'TOL_5', 'TOL_10', 'TOL_15', 'TOL_20_PLUS')),
  add column profit_protection_preference text
    check (profit_protection_preference in ('PROTECT_EARLY', 'BALANCED', 'LET_WINNERS_RUN')),
  add column concentration_comfort text
    check (concentration_comfort in ('SMALL_POSITIONS', 'MODERATE', 'CONCENTRATED')),
  add column liquidity_need text
    check (liquidity_need in ('SOON', 'POSSIBLY', 'LONGER_TERM')),
  add column excluded_asset_classes text[] not null default '{}',
  add column investment_profile_completed_at timestamptz,
  add column investment_profile_version integer not null default 1;

comment on column public.user_settings.investment_goal is
  'Personal Investment Profile V2 — primary reason the user invests. Null = not yet stated (never defaulted).';
comment on column public.user_settings.investment_goal_secondary is
  'Personal Investment Profile V2 — optional secondary goal, same vocabulary as investment_goal.';
comment on column public.user_settings.stated_risk_label is
  'Personal Investment Profile V2 — the user''s own self-selected risk label, kept distinct from the derived risk_profile column (which is what engines consume) so a stated/effective conflict can be detected and explained later. See src/features/investment-profile/risk.ts.';
comment on column public.user_settings.behavioral_risk_reaction is
  'Personal Investment Profile V2 — answer to "if your portfolio fell 10% in a short period, what would you most likely do?" Combined with portfolio_decline_tolerance and stated_risk_label to derive the effective risk_profile.';
comment on column public.user_settings.portfolio_decline_tolerance is
  'Personal Investment Profile V2 — the largest temporary portfolio decline the user says they could tolerate without panicking.';
comment on column public.user_settings.activity_style is
  'Personal Investment Profile V2 — how often the user wants Wavjor to surface decisions (fewer/higher-confidence vs. more frequent).';
comment on column public.user_settings.experience_level is
  'Personal Investment Profile V2 — used only for explanation depth/terminology, never to alter market truth or recommendations.';
comment on column public.user_settings.investable_capital_range is
  'Personal Investment Profile V2 — privacy-friendly band, not an exact figure. Never net worth/income.';
comment on column public.user_settings.monthly_contribution_range is
  'Personal Investment Profile V2 — whether/how much fresh capital the user regularly adds; informs future "add" guidance only.';
comment on column public.user_settings.position_loss_tolerance is
  'Personal Investment Profile V2 — loss on a SINGLE position the user says would make them uncomfortable. Stored as a stated preference, never as an automatic stop-loss rule.';
comment on column public.user_settings.profit_protection_preference is
  'Personal Investment Profile V2 — how the user wants Wavjor to behave when a profitable position''s confidence starts weakening.';
comment on column public.user_settings.concentration_comfort is
  'Personal Investment Profile V2 — stated comfort with one position becoming a large share of the portfolio.';
comment on column public.user_settings.liquidity_need is
  'Personal Investment Profile V2 — whether the invested capital might be needed back on short notice.';
comment on column public.user_settings.excluded_asset_classes is
  'Personal Investment Profile V2 — asset classes the user explicitly opted out of (distinct from investment_interests, which is the "interested in" list). Never used to permanently hide a risk-mismatched opportunity unless the class itself is excluded here.';
comment on column public.user_settings.investment_profile_completed_at is
  'Personal Investment Profile V2 — set once the user finishes the profile review step (onboarding or Settings). Used as the "has this user ever actually stated a horizon/risk value, vs. is it still sitting on the column default" signal for profile-completeness checks, since risk_profile/investment_horizon themselves are NOT NULL with defaults and can''t distinguish "stated" from "defaulted" on their own.';
comment on column public.user_settings.investment_profile_version is
  'Personal Investment Profile V2 — bumped only if the profile''s field contract changes in a way old stored rows can''t be interpreted under without migration.';

-- portfolio_holdings ---------------------------------------------------------

alter table public.portfolio_holdings
  add column cost_basis_estimated boolean not null default false;

comment on column public.portfolio_holdings.cost_basis_estimated is
  'Personal Investment Profile V2 Phase 16 — true when the user told onboarding/Add Position they did not know their real average cost, so purchase_price was filled with the live quote at entry time as a neutral placeholder rather than a real cost basis. Future P/L-aware guidance (Decision Guidance V2) must treat this position''s unrealized P/L as unreliable, never as ground truth.';
