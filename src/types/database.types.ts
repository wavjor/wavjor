/**
 * Hand-authored to match supabase/migrations/*.sql until a real project is
 * linked and this is replaced by `supabase gen types typescript`.
 */

export type AdminRole = "support" | "billing_admin" | "admin" | "super_admin";
export type ProfileStatus = "active" | "suspended";
export type SubscriptionPlan = "free" | "pro" | "enterprise";
// Pre-Phase-31 completion pass — see supabase/migrations/20260815020000_account_deletion_v1.sql
export type AccountDeletionStatus = "active" | "pending_deletion" | "deleted";
// see supabase/migrations/20260815030000_legal_infrastructure_v1.sql
export type LegalDocumentType = "privacy" | "terms" | "cookies";
// see supabase/migrations/20260815040000_research_experiment_framework_v1.sql
export type ExperimentStatus = "DRAFT" | "READY" | "RUNNING" | "PAUSED" | "COMPLETE" | "CANCELLED";
export type ExperimentVariantKind = "CONTROL" | "CANDIDATE";
// see supabase/migrations/20260815050000_market_regime_lab_v1.sql
export type MarketTrendRegime = "TREND_UP" | "TREND_DOWN" | "RANGE";
export type MarketVolatilityRegime = "LOW_VOL" | "NORMAL_VOL" | "HIGH_VOL";
export type AssetType = "equity" | "crypto" | "commodity" | "cash";
// Money & Transaction Foundation V1 — see
// supabase/migrations/20260819000000_position_transaction_ledger_v1.sql
export type PortfolioTransactionKind = "BUY" | "ADD" | "REDUCE" | "CLOSE";
// "background-intelligence" is hand-added ahead of codegen: migration
// 20260810030000_background_intelligence_notifications.sql adds this enum
// value but is deliberately NOT yet applied to the linked project (Docker
// isn't installed locally, so `supabase gen types` can't run against it
// either). Regenerate this file for real once that migration is applied —
// this manual edit only exists so the new code compiles in the meantime.
export type AlertRuleCategory = "price" | "portfolio-risk" | "background-intelligence";
export type NotificationMethod = "push" | "email" | "sms";
export type AlertType = "price_above" | "price_below" | "percent_change";
// Smart Alerts V2 — see supabase/migrations/20260814050000_smart_alerts_v2.sql
export type NotificationType = "price_alert" | "system" | "smart_alert";
export type SmartAlertSeverityRow = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type SmartAlertCategoryRow =
  | "POSITION_RISK"
  | "POSITION_RECOVERY"
  | "NEW_OPPORTUNITY"
  | "OPPORTUNITY_WEAKENED"
  | "DECISION_CHANGED"
  | "THESIS_WARNING"
  | "PROFILE_OR_PORTFOLIO_RISK"
  | "SYSTEM_STATUS";
export type PreferredCurrency = "USD" | "TRY";
// Hand-added ahead of codegen — Internationalization V1 (Phase 12.7), mirrors
// SUPPORTED_LOCALES in src/i18n/locales.ts.
export type LocaleDb = "en" | "tr";
export type InvestmentInterest = "stocks" | "etfs" | "crypto" | "forex" | "commodities" | "indices";
// Market Intelligence V2 Phase 5 — see supabase/migrations/20260813000000_personal_relevance_profile.sql
export type RiskProfileDb = "CONSERVATIVE" | "BALANCED" | "AGGRESSIVE";
export type InvestmentHorizonDb = "SHORT_TERM" | "SWING" | "MEDIUM_TERM" | "LONG_TERM";
// Personal Investment Profile V2 — see supabase/migrations/20260814030000_personal_investment_profile_v2.sql
export type InvestmentGoalDb =
  "CAPITAL_GROWTH" | "CAPITAL_PRESERVATION" | "INCOME" | "AGGRESSIVE_GROWTH" | "BALANCED";
export type BehavioralRiskReactionDb = "REDUCE_QUICKLY" | "WAIT" | "ADD_ON_WEAKNESS";
export type PortfolioDeclineToleranceDb =
  "UNDER_5" | "5_TO_10" | "10_TO_20" | "20_TO_30" | "OVER_30";
export type ActivityStyleDb = "LOW_ACTIVITY" | "BALANCED_ACTIVITY" | "ACTIVE";
export type ExperienceLevelDb = "BEGINNER" | "INTERMEDIATE" | "EXPERIENCED";
export type CapitalRangeDb =
  "UNDER_1K" | "1K_5K" | "5K_10K" | "10K_25K" | "25K_50K" | "50K_100K" | "OVER_100K";
export type ContributionRangeDb = "NONE" | "SMALL" | "MEDIUM" | "LARGE";
export type PositionLossToleranceDb = "TOL_3" | "TOL_5" | "TOL_10" | "TOL_15" | "TOL_20_PLUS";
export type ProfitProtectionPreferenceDb = "PROTECT_EARLY" | "BALANCED" | "LET_WINNERS_RUN";
export type ConcentrationComfortDb = "SMALL_POSITIONS" | "MODERATE" | "CONCENTRATED";
export type LiquidityNeedDb = "SOON" | "POSSIBLY" | "LONGER_TERM";
export type AiChatCreditTransactionType = "grant" | "consume" | "adjustment" | "refund";
export type AiChatMessageRole = "user" | "assistant" | "system";
/** Shape of `ai_chat_messages.metadata` (jsonb) — see the Phase 5 migration `20260804000000_ai_chat_message_metadata.sql`. */
export type AiChatMessageMetadataRow = {
  keyPoints: string[];
  relatedAssets: string[];
  warnings: string[];
  confidence: number;
  provider: "deterministic" | "openai";
  model: string | null;
};

// Memory Engine (Phase 3B) — see `20260806000000_memory_engine_persistence.sql`.
// Every enum here mirrors a union type in `src/features/memory-engine/types.ts` 1:1.
export type MemoryType =
  | "PRIOR_FINDING"
  | "PRIOR_RESEARCH"
  | "RECURRENCE"
  | "EXPLICIT_PREFERENCE"
  | "INFERRED_PREFERENCE"
  | "DISMISSAL"
  | "EVENT_SUMMARY"
  | "SOURCE_RELIABILITY"
  | "NEXT_CONSIDERATION_HISTORY";
export type MemoryScopeKind =
  "user-private" | "portfolio-specific" | "asset-specific" | "market-wide" | "system-global";
export type MemorySourceRow =
  "intelligence-engine" | "intelligence-brain" | "research-engine" | "user-interaction" | "system";
export type MemoryConfidenceBasisRow =
  "single-observation" | "repeated-observation" | "explicit-user-statement" | "system-derived";
export type MemoryStatusRow =
  "ACTIVE" | "STALE" | "SUPERSEDED" | "CONFLICTED" | "ARCHIVED" | "EXPIRED" | "DELETED";
export type MemoryConflictKindRow =
  "explicit-vs-inferred" | "inferred-vs-inferred" | "stale-vs-fresh-disagreement";
export type MemoryConflictResolutionRuleRow =
  "explicit-wins" | "most-recent-wins" | "manual-review-required";
export type MemoryLinkKind = "conflicts-with";
export type MemoryAccessActionRow =
  "CREATE" | "REINFORCE" | "SUPERSEDE" | "CONFLICT" | "REJECT" | "READ";
export type MemoryFeedbackSignal = "helpful" | "not-helpful" | "incorrect" | "dismiss";

// Reasoning Engine (Phase 4D.1) — see `20260808000000_reasoning_engine_persistence.sql`.
// Every enum here mirrors a union type in `src/features/reasoning-engine/types.ts` 1:1.
export type ReasoningModeRow =
  "NO_REASONING_NEEDED" | "LIGHT" | "STANDARD" | "DEEP" | "INSUFFICIENT_CONTEXT";
export type ReasoningResultStatusRow =
  | "COMPLETED"
  | "PARTIAL"
  | "INSUFFICIENT_EVIDENCE"
  | "CONFLICTING_EVIDENCE"
  | "NO_REASONING_NEEDED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";
export type ReasoningConfidenceTierRow = "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";

// Reasoning Engine feedback (Phase 4D.2) — see `20260808010000_reasoning_feedback.sql`.
export type ReasoningFeedbackTypeRow = "HELPFUL" | "NOT_HELPFUL" | "UNCLEAR";

// Signal Engine (V1) — see `20260809000000_signal_engine_persistence.sql`.
// Every enum here mirrors a union type in `src/features/signal-engine/types.ts` 1:1.
export type SignalLifecycleStateRow =
  "NEW" | "ACTIVE" | "STRENGTHENING" | "WEAKENING" | "INVALIDATED" | "CLOSED";
export type SignalMarketDirectionRow =
  "POSITIVE" | "NEUTRAL" | "NEGATIVE" | "INSUFFICIENT_EVIDENCE";
export type SignalActionDirectionRow =
  | "CONSIDER_NEW_POSITION"
  | "WATCH"
  | "HOLD"
  | "CONSIDER_REDUCING_RISK"
  | "REEVALUATE_POSITION"
  | "INSUFFICIENT_EVIDENCE";

// Radar Engine (V1) — see `20260810000000_radar_engine_persistence.sql`.
// Every enum here mirrors a union type in `src/features/radar-engine/types.ts` 1:1.
export type RadarLifecycleStateRow =
  "NEW" | "ACTIVE" | "STRENGTHENING" | "WEAKENING" | "RESOLVED" | "INVALIDATED";
export type RadarAreaRow = "PORTFOLIO_IMPACT" | "OPPORTUNITY" | "WORLD";
export type RadarSeverityBandRow = "NORMAL" | "IMPORTANT" | "CRITICAL";

// Background Orchestration (V1) — see `20260810010000_background_orchestration.sql`.
// Every enum here mirrors a union type in `src/features/background-orchestration/types.ts` 1:1.
export type OrchestrationJobTypeRow =
  "SHARED_CHEAP_WATCH" | "USER_EVALUATION" | "GLOBAL_MARKET_SCAN" | "OUTCOME_EVALUATION";
export type OrchestrationJobStatusRow =
  "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "SKIPPED" | "DEFERRED";
export type OrchestrationRunStatusRow = "SUCCEEDED" | "FAILED" | "SKIPPED";

// Position Protection & Decision Tracking (V1) — see
// `20260814040000_decision_tracking_persistence.sql`. Every enum here
// mirrors a union type in `src/features/human-action-engine/types.ts` /
// `src/features/decision-tracking/types.ts` 1:1.
export type HumanActionRow =
  | "CONSIDER_BUYING"
  | "WAIT"
  | "HOLD"
  | "CONSIDER_ADDING"
  | "CONSIDER_REDUCING"
  | "CONSIDER_SELLING"
  | "STAY_AWAY"
  | "NO_ACTION_NEEDED";
export type DecisionEventSeverityRow = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          avatar_url: string | null;
          plan: SubscriptionPlan;
          stripe_customer_id: string | null;
          admin_role: AdminRole | null;
          status: ProfileStatus;
          onboarding_complete: boolean;
          // Pre-Phase-31 completion pass — see 20260815020000_account_deletion_v1.sql
          deletion_status: AccountDeletionStatus;
          deletion_requested_at: string | null;
          deletion_effective_at: string | null;
          deletion_cancelled_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          avatar_url?: string | null;
          plan?: SubscriptionPlan;
          stripe_customer_id?: string | null;
          admin_role?: AdminRole | null;
          status?: ProfileStatus;
          onboarding_complete?: boolean;
          deletion_status?: AccountDeletionStatus;
          deletion_requested_at?: string | null;
          deletion_effective_at?: string | null;
          deletion_cancelled_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          avatar_url?: string | null;
          plan?: SubscriptionPlan;
          stripe_customer_id?: string | null;
          admin_role?: AdminRole | null;
          status?: ProfileStatus;
          onboarding_complete?: boolean;
          deletion_status?: AccountDeletionStatus;
          deletion_requested_at?: string | null;
          deletion_effective_at?: string | null;
          deletion_cancelled_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      account_deletion_audit: {
        Row: {
          id: string;
          user_id: string;
          email: string;
          requested_at: string;
          effective_at: string;
          cancelled_at: string | null;
          deleted_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          email: string;
          requested_at: string;
          effective_at: string;
          cancelled_at?: string | null;
          deleted_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          email?: string;
          requested_at?: string;
          effective_at?: string;
          cancelled_at?: string | null;
          deleted_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      legal_documents: {
        Row: {
          document_type: LegalDocumentType;
          version: string;
          effective_date: string;
          updated_at: string;
        };
        Insert: {
          document_type: LegalDocumentType;
          version: string;
          effective_date: string;
          updated_at?: string;
        };
        Update: {
          document_type?: LegalDocumentType;
          version?: string;
          effective_date?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      legal_acceptances: {
        Row: {
          id: string;
          user_id: string;
          document_type: LegalDocumentType;
          version: string;
          accepted_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          document_type: LegalDocumentType;
          version: string;
          accepted_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          document_type?: LegalDocumentType;
          version?: string;
          accepted_at?: string;
        };
        Relationships: [];
      };
      experiments: {
        Row: {
          id: string;
          name: string;
          hypothesis: string;
          status: ExperimentStatus;
          owner_note: string | null;
          created_by: string | null;
          created_at: string;
          started_at: string | null;
          ended_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          hypothesis: string;
          status?: ExperimentStatus;
          owner_note?: string | null;
          created_by?: string | null;
          created_at?: string;
          started_at?: string | null;
          ended_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          hypothesis?: string;
          status?: ExperimentStatus;
          owner_note?: string | null;
          created_by?: string | null;
          created_at?: string;
          started_at?: string | null;
          ended_at?: string | null;
        };
        Relationships: [];
      };
      experiment_variants: {
        Row: {
          id: string;
          experiment_id: string;
          kind: ExperimentVariantKind;
          label: string;
          description: string | null;
          config_snapshot: unknown;
          config_hash: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          experiment_id: string;
          kind: ExperimentVariantKind;
          label: string;
          description?: string | null;
          config_snapshot?: unknown;
          config_hash: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          experiment_id?: string;
          kind?: ExperimentVariantKind;
          label?: string;
          description?: string | null;
          config_snapshot?: unknown;
          config_hash?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      experiment_assignments: {
        Row: {
          id: string;
          experiment_id: string;
          variant_id: string;
          subject_key: string;
          assigned_at: string;
        };
        Insert: {
          id?: string;
          experiment_id: string;
          variant_id: string;
          subject_key: string;
          assigned_at?: string;
        };
        Update: {
          id?: string;
          experiment_id?: string;
          variant_id?: string;
          subject_key?: string;
          assigned_at?: string;
        };
        Relationships: [];
      };
      experiment_observations: {
        Row: {
          id: string;
          experiment_id: string;
          variant_id: string;
          subject_key: string;
          decision_ref: unknown;
          outcome_ref: unknown;
          observed_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          experiment_id: string;
          variant_id: string;
          subject_key: string;
          decision_ref: unknown;
          outcome_ref?: unknown;
          observed_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          experiment_id?: string;
          variant_id?: string;
          subject_key?: string;
          decision_ref?: unknown;
          outcome_ref?: unknown;
          observed_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      market_regime_snapshots: {
        Row: {
          id: string;
          computed_at: string;
          index_symbol: string;
          window_trading_days: number;
          trend: MarketTrendRegime;
          volatility: MarketVolatilityRegime;
          created_at: string;
        };
        Insert: {
          id?: string;
          computed_at: string;
          index_symbol: string;
          window_trading_days: number;
          trend: MarketTrendRegime;
          volatility: MarketVolatilityRegime;
          created_at?: string;
        };
        Update: {
          id?: string;
          computed_at?: string;
          index_symbol?: string;
          window_trading_days?: number;
          trend?: MarketTrendRegime;
          volatility?: MarketVolatilityRegime;
          created_at?: string;
        };
        Relationships: [];
      };
      feature_flags: {
        Row: {
          id: string;
          key: string;
          description: string | null;
          is_enabled: boolean;
          rollout_percentage: number;
          target_plans: string[];
          target_user_ids: string[];
          created_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          key: string;
          description?: string | null;
          is_enabled?: boolean;
          rollout_percentage?: number;
          target_plans?: string[];
          target_user_ids?: string[];
          created_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          key?: string;
          description?: string | null;
          is_enabled?: boolean;
          rollout_percentage?: number;
          target_plans?: string[];
          target_user_ids?: string[];
          created_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      system_settings: {
        Row: {
          key: string;
          value: unknown;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          key: string;
          value: unknown;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          key?: string;
          value?: unknown;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      portfolios: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          description: string | null;
          cash_balance: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name?: string;
          description?: string | null;
          cash_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          description?: string | null;
          cash_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      portfolio_holdings: {
        Row: {
          id: string;
          portfolio_id: string;
          symbol: string;
          name: string;
          asset_type: AssetType;
          quantity: number;
          purchase_price: number;
          current_price: number;
          currency: "USD" | "TRY";
          // Hand-added ahead of codegen — Personal Investment Profile V2.
          cost_basis_estimated: boolean;
          // Hand-added ahead of codegen — Money & Transaction Foundation V1.
          opened_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          portfolio_id: string;
          symbol: string;
          name: string;
          asset_type: AssetType;
          quantity: number;
          purchase_price: number;
          current_price?: number;
          currency?: "USD" | "TRY";
          cost_basis_estimated?: boolean;
          opened_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          portfolio_id?: string;
          symbol?: string;
          name?: string;
          asset_type?: AssetType;
          quantity?: number;
          purchase_price?: number;
          current_price?: number;
          currency?: "USD" | "TRY";
          cost_basis_estimated?: boolean;
          opened_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      portfolio_transactions: {
        Row: {
          id: string;
          user_id: string;
          portfolio_id: string;
          holding_id: string | null;
          symbol: string;
          kind: PortfolioTransactionKind;
          quantity: number;
          execution_price: number;
          gross_amount: number;
          transaction_date: string;
          realized_pnl: number | null;
          recommendation_event_id: string | null;
          recommended_amount: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          portfolio_id: string;
          holding_id?: string | null;
          symbol: string;
          kind: PortfolioTransactionKind;
          quantity: number;
          execution_price: number;
          gross_amount: number;
          transaction_date: string;
          realized_pnl?: number | null;
          recommendation_event_id?: string | null;
          recommended_amount?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          portfolio_id?: string;
          holding_id?: string | null;
          symbol?: string;
          kind?: PortfolioTransactionKind;
          quantity?: number;
          execution_price?: number;
          gross_amount?: number;
          transaction_date?: string;
          realized_pnl?: number | null;
          recommendation_event_id?: string | null;
          recommended_amount?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      position_corrections: {
        Row: {
          id: string;
          user_id: string;
          portfolio_id: string;
          holding_id: string | null;
          symbol: string;
          previous_quantity: number;
          previous_purchase_price: number;
          previous_opened_at: string | null;
          corrected_quantity: number;
          corrected_purchase_price: number;
          corrected_opened_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          portfolio_id: string;
          holding_id?: string | null;
          symbol: string;
          previous_quantity: number;
          previous_purchase_price: number;
          previous_opened_at?: string | null;
          corrected_quantity: number;
          corrected_purchase_price: number;
          corrected_opened_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          portfolio_id?: string;
          holding_id?: string | null;
          symbol?: string;
          previous_quantity?: number;
          previous_purchase_price?: number;
          previous_opened_at?: string | null;
          corrected_quantity?: number;
          corrected_purchase_price?: number;
          corrected_opened_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      user_settings: {
        Row: {
          id: string;
          user_id: string;
          two_factor_enabled: boolean;
          email_alerts_ai: boolean;
          alert_preferences: Record<string, boolean>;
          timezone: string | null;
          preferred_currency: PreferredCurrency;
          investment_interests: InvestmentInterest[];
          // Hand-added ahead of codegen — see AlertRuleCategory's comment above.
          background_intelligence_last_seen_at: string | null;
          // Hand-added ahead of codegen — Market Intelligence V2 Phase 5.
          risk_profile: RiskProfileDb;
          investment_horizon: InvestmentHorizonDb;
          // Hand-added ahead of codegen — Personal Investment Profile V2.
          investment_goal: InvestmentGoalDb | null;
          investment_goal_secondary: InvestmentGoalDb | null;
          stated_risk_label: RiskProfileDb | null;
          behavioral_risk_reaction: BehavioralRiskReactionDb | null;
          portfolio_decline_tolerance: PortfolioDeclineToleranceDb | null;
          activity_style: ActivityStyleDb | null;
          experience_level: ExperienceLevelDb | null;
          investable_capital_range: CapitalRangeDb | null;
          monthly_contribution_range: ContributionRangeDb | null;
          // Hand-added ahead of codegen — Cash / Deployable Capital V1.
          deployable_capital_amount: number | null;
          deployable_capital_total_cash: number | null;
          deployable_capital_reserved_cash: number | null;
          deployable_capital_currency: string | null;
          deployable_capital_updated_at: string | null;
          // Hand-added ahead of codegen — Money & Transaction Foundation V1.
          // Distinct from deployable_capital_reserved_cash above — see that
          // migration's column comment.
          portfolio_reserved_cash: number | null;
          position_loss_tolerance: PositionLossToleranceDb | null;
          profit_protection_preference: ProfitProtectionPreferenceDb | null;
          concentration_comfort: ConcentrationComfortDb | null;
          liquidity_need: LiquidityNeedDb | null;
          excluded_asset_classes: InvestmentInterest[];
          // Hand-added ahead of codegen — Settings & Onboarding V1, see
          // supabase/migrations/20260819010000_position_sizing_preferences_v1.sql.
          max_single_position_weight_percent: number | null;
          target_position_count: number | null;
          investment_profile_completed_at: string | null;
          investment_profile_version: number;
          // Hand-added ahead of codegen — Internationalization V1 (Phase 12.7).
          locale: LocaleDb;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          two_factor_enabled?: boolean;
          email_alerts_ai?: boolean;
          alert_preferences?: Record<string, boolean>;
          timezone?: string | null;
          preferred_currency?: PreferredCurrency;
          investment_interests?: InvestmentInterest[];
          background_intelligence_last_seen_at?: string | null;
          risk_profile?: RiskProfileDb;
          investment_horizon?: InvestmentHorizonDb;
          investment_goal?: InvestmentGoalDb | null;
          investment_goal_secondary?: InvestmentGoalDb | null;
          stated_risk_label?: RiskProfileDb | null;
          behavioral_risk_reaction?: BehavioralRiskReactionDb | null;
          portfolio_decline_tolerance?: PortfolioDeclineToleranceDb | null;
          activity_style?: ActivityStyleDb | null;
          experience_level?: ExperienceLevelDb | null;
          investable_capital_range?: CapitalRangeDb | null;
          monthly_contribution_range?: ContributionRangeDb | null;
          deployable_capital_amount?: number | null;
          deployable_capital_total_cash?: number | null;
          deployable_capital_reserved_cash?: number | null;
          deployable_capital_currency?: string | null;
          deployable_capital_updated_at?: string | null;
          portfolio_reserved_cash?: number | null;
          position_loss_tolerance?: PositionLossToleranceDb | null;
          profit_protection_preference?: ProfitProtectionPreferenceDb | null;
          concentration_comfort?: ConcentrationComfortDb | null;
          liquidity_need?: LiquidityNeedDb | null;
          excluded_asset_classes?: InvestmentInterest[];
          max_single_position_weight_percent?: number | null;
          target_position_count?: number | null;
          investment_profile_completed_at?: string | null;
          investment_profile_version?: number;
          locale?: LocaleDb;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          two_factor_enabled?: boolean;
          email_alerts_ai?: boolean;
          alert_preferences?: Record<string, boolean>;
          timezone?: string | null;
          preferred_currency?: PreferredCurrency;
          investment_interests?: InvestmentInterest[];
          background_intelligence_last_seen_at?: string | null;
          risk_profile?: RiskProfileDb;
          investment_horizon?: InvestmentHorizonDb;
          investment_goal?: InvestmentGoalDb | null;
          investment_goal_secondary?: InvestmentGoalDb | null;
          stated_risk_label?: RiskProfileDb | null;
          behavioral_risk_reaction?: BehavioralRiskReactionDb | null;
          portfolio_decline_tolerance?: PortfolioDeclineToleranceDb | null;
          activity_style?: ActivityStyleDb | null;
          experience_level?: ExperienceLevelDb | null;
          investable_capital_range?: CapitalRangeDb | null;
          monthly_contribution_range?: ContributionRangeDb | null;
          deployable_capital_amount?: number | null;
          deployable_capital_total_cash?: number | null;
          deployable_capital_reserved_cash?: number | null;
          deployable_capital_currency?: string | null;
          deployable_capital_updated_at?: string | null;
          portfolio_reserved_cash?: number | null;
          position_loss_tolerance?: PositionLossToleranceDb | null;
          profit_protection_preference?: ProfitProtectionPreferenceDb | null;
          concentration_comfort?: ConcentrationComfortDb | null;
          liquidity_need?: LiquidityNeedDb | null;
          excluded_asset_classes?: InvestmentInterest[];
          max_single_position_weight_percent?: number | null;
          target_position_count?: number | null;
          investment_profile_completed_at?: string | null;
          investment_profile_version?: number;
          locale?: LocaleDb;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      watchlist_items: {
        Row: {
          id: string;
          user_id: string;
          symbol: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          symbol: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          symbol?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      alert_rules: {
        Row: {
          id: string;
          user_id: string;
          category: AlertRuleCategory;
          target_label: string;
          metric_label: string;
          notification_method: NotificationMethod;
          enabled: boolean;
          is_ai_generated: boolean;
          last_triggered_at: string | null;
          triggered_today: boolean;
          symbol: string | null;
          alert_type: AlertType | null;
          target_value: number | null;
          alert_name: string | null;
          condition_met: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          category: AlertRuleCategory;
          target_label: string;
          metric_label: string;
          notification_method?: NotificationMethod;
          enabled?: boolean;
          is_ai_generated?: boolean;
          last_triggered_at?: string | null;
          triggered_today?: boolean;
          symbol?: string | null;
          alert_type?: AlertType | null;
          target_value?: number | null;
          alert_name?: string | null;
          condition_met?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          category?: AlertRuleCategory;
          target_label?: string;
          metric_label?: string;
          notification_method?: NotificationMethod;
          enabled?: boolean;
          is_ai_generated?: boolean;
          last_triggered_at?: string | null;
          triggered_today?: boolean;
          symbol?: string | null;
          alert_type?: AlertType | null;
          target_value?: number | null;
          alert_name?: string | null;
          condition_met?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          type: NotificationType;
          title: string;
          message: string;
          symbol: string | null;
          alert_rule_id: string | null;
          read: boolean;
          // Hand-added ahead of codegen — Market Intelligence V2 Phase 9.
          source_event_id: string | null;
          // Hand-added ahead of codegen — Smart Alerts V2.
          severity: SmartAlertSeverityRow | null;
          category: SmartAlertCategoryRow | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type?: NotificationType;
          title: string;
          message: string;
          symbol?: string | null;
          alert_rule_id?: string | null;
          read?: boolean;
          source_event_id?: string | null;
          severity?: SmartAlertSeverityRow | null;
          category?: SmartAlertCategoryRow | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          type?: NotificationType;
          title?: string;
          message?: string;
          symbol?: string | null;
          alert_rule_id?: string | null;
          read?: boolean;
          source_event_id?: string | null;
          severity?: SmartAlertSeverityRow | null;
          category?: SmartAlertCategoryRow | null;
          created_at?: string;
        };
        Relationships: [];
      };
      ai_chat_credits: {
        Row: {
          id: string;
          user_id: string;
          balance: number;
          lifetime_used: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          balance?: number;
          lifetime_used?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          balance?: number;
          lifetime_used?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ai_chat_credit_transactions: {
        Row: {
          id: string;
          user_id: string;
          amount: number;
          transaction_type: AiChatCreditTransactionType;
          reason: string | null;
          chat_message_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          amount: number;
          transaction_type: AiChatCreditTransactionType;
          reason?: string | null;
          chat_message_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          amount?: number;
          transaction_type?: AiChatCreditTransactionType;
          reason?: string | null;
          chat_message_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      ai_chat_conversations: {
        Row: {
          id: string;
          user_id: string;
          title: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ai_chat_messages: {
        Row: {
          id: string;
          conversation_id: string;
          user_id: string;
          role: AiChatMessageRole;
          content: string;
          metadata: AiChatMessageMetadataRow | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          user_id: string;
          role: AiChatMessageRole;
          content: string;
          metadata?: AiChatMessageMetadataRow | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          conversation_id?: string;
          user_id?: string;
          role?: AiChatMessageRole;
          content?: string;
          metadata?: AiChatMessageMetadataRow | null;
          created_at?: string;
        };
        Relationships: [];
      };
      memory_records: {
        Row: {
          id: string;
          type: MemoryType;
          scope_kind: MemoryScopeKind;
          user_id: string | null;
          portfolio_id: string | null;
          symbol: string | null;
          source: MemorySourceRow;
          status: MemoryStatusRow;
          confidence_score: number;
          confidence_basis: MemoryConfidenceBasisRow;
          observation_count: number;
          subject_key: string;
          related_entities: unknown;
          related_finding_ids: string[];
          related_research_ids: string[];
          related_cache_fingerprint: string | null;
          payload: unknown;
          explicit_expires_at: string | null;
          created_at: string;
          last_observed_at: string;
          last_accessed_at: string | null;
          decay_half_life_days: number | null;
          decay_floor_confidence: number;
          decay_stale_after_days: number | null;
          decay_expire_after_days: number | null;
          supersedes: string | null;
          written_by_engine: MemorySourceRow;
          written_by_version: string;
        };
        Insert: {
          id?: string;
          type: MemoryType;
          scope_kind: MemoryScopeKind;
          user_id?: string | null;
          portfolio_id?: string | null;
          symbol?: string | null;
          source: MemorySourceRow;
          status?: MemoryStatusRow;
          confidence_score: number;
          confidence_basis: MemoryConfidenceBasisRow;
          observation_count?: number;
          subject_key: string;
          related_entities?: unknown;
          related_finding_ids?: string[];
          related_research_ids?: string[];
          related_cache_fingerprint?: string | null;
          payload: unknown;
          explicit_expires_at?: string | null;
          created_at?: string;
          last_observed_at?: string;
          last_accessed_at?: string | null;
          decay_half_life_days?: number | null;
          decay_floor_confidence?: number;
          decay_stale_after_days?: number | null;
          decay_expire_after_days?: number | null;
          supersedes?: string | null;
          written_by_engine: MemorySourceRow;
          written_by_version: string;
        };
        Update: {
          id?: string;
          type?: MemoryType;
          scope_kind?: MemoryScopeKind;
          user_id?: string | null;
          portfolio_id?: string | null;
          symbol?: string | null;
          source?: MemorySourceRow;
          status?: MemoryStatusRow;
          confidence_score?: number;
          confidence_basis?: MemoryConfidenceBasisRow;
          observation_count?: number;
          subject_key?: string;
          related_entities?: unknown;
          related_finding_ids?: string[];
          related_research_ids?: string[];
          related_cache_fingerprint?: string | null;
          payload?: unknown;
          explicit_expires_at?: string | null;
          created_at?: string;
          last_observed_at?: string;
          last_accessed_at?: string | null;
          decay_half_life_days?: number | null;
          decay_floor_confidence?: number;
          decay_stale_after_days?: number | null;
          decay_expire_after_days?: number | null;
          supersedes?: string | null;
          written_by_engine?: MemorySourceRow;
          written_by_version?: string;
        };
        Relationships: [];
      };
      memory_links: {
        Row: {
          id: string;
          memory_record_id: string;
          linked_record_id: string;
          link_kind: MemoryLinkKind;
          conflict_kind: MemoryConflictKindRow | null;
          resolution_rule: MemoryConflictResolutionRuleRow | null;
          description: string | null;
          resolved_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          memory_record_id: string;
          linked_record_id: string;
          link_kind: MemoryLinkKind;
          conflict_kind?: MemoryConflictKindRow | null;
          resolution_rule?: MemoryConflictResolutionRuleRow | null;
          description?: string | null;
          resolved_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          memory_record_id?: string;
          linked_record_id?: string;
          link_kind?: MemoryLinkKind;
          conflict_kind?: MemoryConflictKindRow | null;
          resolution_rule?: MemoryConflictResolutionRuleRow | null;
          description?: string | null;
          resolved_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      memory_access_log: {
        Row: {
          id: string;
          action: MemoryAccessActionRow;
          scope_kind: MemoryScopeKind;
          user_id: string | null;
          portfolio_id: string | null;
          symbol: string | null;
          subject_key: string | null;
          memory_record_id: string | null;
          occurred_at: string;
        };
        Insert: {
          id?: string;
          action: MemoryAccessActionRow;
          scope_kind: MemoryScopeKind;
          user_id?: string | null;
          portfolio_id?: string | null;
          symbol?: string | null;
          subject_key?: string | null;
          memory_record_id?: string | null;
          occurred_at?: string;
        };
        Update: {
          id?: string;
          action?: MemoryAccessActionRow;
          scope_kind?: MemoryScopeKind;
          user_id?: string | null;
          portfolio_id?: string | null;
          symbol?: string | null;
          subject_key?: string | null;
          memory_record_id?: string | null;
          occurred_at?: string;
        };
        Relationships: [];
      };
      memory_feedback: {
        Row: {
          id: string;
          memory_record_id: string;
          user_id: string;
          signal: MemoryFeedbackSignal;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          memory_record_id: string;
          user_id: string;
          signal: MemoryFeedbackSignal;
          note?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          memory_record_id?: string;
          user_id?: string;
          signal?: MemoryFeedbackSignal;
          note?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      memory_tombstones: {
        Row: {
          id: string;
          record_hash: string;
          deleted_at: string;
          reason: string;
        };
        Insert: {
          id?: string;
          record_hash: string;
          deleted_at?: string;
          reason: string;
        };
        Update: {
          id?: string;
          record_hash?: string;
          deleted_at?: string;
          reason?: string;
        };
        Relationships: [];
      };
      reasoning_results: {
        Row: {
          id: string;
          user_id: string;
          finding_id: string;
          request_id: string;
          cache_fingerprint: string;
          mode: ReasoningModeRow;
          status: ReasoningResultStatusRow;
          confidence_tier: ReasoningConfidenceTierRow;
          confidence_score: number | null;
          deterministic_version: string;
          payload: unknown;
          created_at: string;
          expires_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          finding_id: string;
          request_id: string;
          cache_fingerprint: string;
          mode: ReasoningModeRow;
          status: ReasoningResultStatusRow;
          confidence_tier: ReasoningConfidenceTierRow;
          confidence_score?: number | null;
          deterministic_version: string;
          payload: unknown;
          created_at: string;
          expires_at: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          finding_id?: string;
          request_id?: string;
          cache_fingerprint?: string;
          mode?: ReasoningModeRow;
          status?: ReasoningResultStatusRow;
          confidence_tier?: ReasoningConfidenceTierRow;
          confidence_score?: number | null;
          deterministic_version?: string;
          payload?: unknown;
          created_at?: string;
          expires_at?: string;
        };
        Relationships: [];
      };
      reasoning_feedback: {
        Row: {
          id: string;
          user_id: string;
          reasoning_result_id: string;
          feedback_type: ReasoningFeedbackTypeRow;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          reasoning_result_id: string;
          feedback_type: ReasoningFeedbackTypeRow;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          reasoning_result_id?: string;
          feedback_type?: ReasoningFeedbackTypeRow;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      signal_states: {
        Row: {
          user_id: string;
          signal_id: string;
          symbol: string;
          lifecycle: SignalLifecycleStateRow;
          direction: SignalMarketDirectionRow;
          action_direction: SignalActionDirectionRow;
          strength_score: number;
          history_event_count: number;
          payload: unknown;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          signal_id: string;
          symbol: string;
          lifecycle: SignalLifecycleStateRow;
          direction: SignalMarketDirectionRow;
          action_direction: SignalActionDirectionRow;
          strength_score: number;
          history_event_count: number;
          payload: unknown;
          created_at: string;
          updated_at: string;
        };
        Update: {
          user_id?: string;
          signal_id?: string;
          symbol?: string;
          lifecycle?: SignalLifecycleStateRow;
          direction?: SignalMarketDirectionRow;
          action_direction?: SignalActionDirectionRow;
          strength_score?: number;
          history_event_count?: number;
          payload?: unknown;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      signal_history: {
        Row: {
          user_id: string;
          event_id: string;
          signal_id: string;
          occurred_at: string;
          new_lifecycle: SignalLifecycleStateRow;
          payload: unknown;
          created_at: string;
        };
        Insert: {
          user_id: string;
          event_id: string;
          signal_id: string;
          occurred_at: string;
          new_lifecycle: SignalLifecycleStateRow;
          payload: unknown;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          event_id?: string;
          signal_id?: string;
          occurred_at?: string;
          new_lifecycle?: SignalLifecycleStateRow;
          payload?: unknown;
          created_at?: string;
        };
        Relationships: [];
      };
      radar_situations: {
        Row: {
          user_id: string;
          situation_id: string;
          identity_key: string;
          area: RadarAreaRow;
          lifecycle: RadarLifecycleStateRow;
          severity_band: RadarSeverityBandRow;
          primary_symbol: string | null;
          history_event_count: number;
          payload: unknown;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          situation_id: string;
          identity_key: string;
          area: RadarAreaRow;
          lifecycle: RadarLifecycleStateRow;
          severity_band: RadarSeverityBandRow;
          primary_symbol?: string | null;
          history_event_count: number;
          payload: unknown;
          created_at: string;
          updated_at: string;
        };
        Update: {
          user_id?: string;
          situation_id?: string;
          identity_key?: string;
          area?: RadarAreaRow;
          lifecycle?: RadarLifecycleStateRow;
          severity_band?: RadarSeverityBandRow;
          primary_symbol?: string | null;
          history_event_count?: number;
          payload?: unknown;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      radar_history: {
        Row: {
          user_id: string;
          event_id: string;
          situation_id: string;
          occurred_at: string;
          new_lifecycle: RadarLifecycleStateRow;
          payload: unknown;
          created_at: string;
        };
        Insert: {
          user_id: string;
          event_id: string;
          situation_id: string;
          occurred_at: string;
          new_lifecycle: RadarLifecycleStateRow;
          payload: unknown;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          event_id?: string;
          situation_id?: string;
          occurred_at?: string;
          new_lifecycle?: RadarLifecycleStateRow;
          payload?: unknown;
          created_at?: string;
        };
        Relationships: [];
      };
      // Hand-added ahead of codegen — Market Intelligence V2 Phase 7. See
      // supabase/migrations/20260813010000_market_scanner_persistence.sql.
      global_candidates: {
        Row: {
          candidate_id: string;
          symbol: string;
          asset_class: string;
          coverage: string;
          qualifies: boolean;
          payload: unknown;
          first_detected_at: string;
          updated_at: string;
        };
        Insert: {
          candidate_id: string;
          symbol: string;
          asset_class: string;
          coverage: string;
          qualifies?: boolean;
          payload: unknown;
          first_detected_at: string;
          updated_at: string;
        };
        Update: {
          candidate_id?: string;
          symbol?: string;
          asset_class?: string;
          coverage?: string;
          qualifies?: boolean;
          payload?: unknown;
          first_detected_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      // Hand-added ahead of codegen — Master Brain Phase 2/3. See
      // supabase/migrations/20260820000000_master_brain_shadow_setup_state.sql.
      master_brain_shadow_setup_state: {
        Row: {
          symbol: string;
          mode: string;
          direction: string;
          strength_score: number;
          strength_band: string;
          time_horizon: string;
          state_hash: string;
          payload: unknown;
          evaluated_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          symbol: string;
          mode?: string;
          direction: string;
          strength_score: number;
          strength_band: string;
          time_horizon: string;
          state_hash: string;
          payload: unknown;
          evaluated_at: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          symbol?: string;
          mode?: string;
          direction?: string;
          strength_score?: number;
          strength_band?: string;
          time_horizon?: string;
          state_hash?: string;
          payload?: unknown;
          evaluated_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      master_brain_shadow_setup_state_history: {
        Row: {
          event_id: string;
          symbol: string;
          mode: string;
          previous_state_hash: string | null;
          new_state_hash: string;
          reason_codes: string[];
          payload: unknown;
          occurred_at: string;
          created_at: string;
        };
        Insert: {
          event_id: string;
          symbol: string;
          mode?: string;
          previous_state_hash?: string | null;
          new_state_hash: string;
          reason_codes?: string[];
          payload: unknown;
          occurred_at: string;
          created_at?: string;
        };
        Update: {
          event_id?: string;
          symbol?: string;
          mode?: string;
          previous_state_hash?: string | null;
          new_state_hash?: string;
          reason_codes?: string[];
          payload?: unknown;
          occurred_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // Hand-added ahead of codegen — Master Brain Phase 4. See
      // supabase/migrations/20260821000000_master_brain_market_state_shadow.sql.
      // NOT applied to any remote project — this migration is local-only.
      master_brain_shadow_market_state: {
        Row: {
          market_id: string;
          mode: string;
          index_symbol: string;
          regime_label: string;
          risk_appetite: string;
          volatility_band: string;
          breadth_state: string;
          state_hash: string;
          payload: unknown;
          evaluated_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          market_id: string;
          mode?: string;
          index_symbol: string;
          regime_label: string;
          risk_appetite: string;
          volatility_band: string;
          breadth_state: string;
          state_hash: string;
          payload: unknown;
          evaluated_at: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          market_id?: string;
          mode?: string;
          index_symbol?: string;
          regime_label?: string;
          risk_appetite?: string;
          volatility_band?: string;
          breadth_state?: string;
          state_hash?: string;
          payload?: unknown;
          evaluated_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      master_brain_shadow_market_state_history: {
        Row: {
          event_id: string;
          market_id: string;
          mode: string;
          previous_state_hash: string | null;
          new_state_hash: string;
          reason_codes: string[];
          payload: unknown;
          occurred_at: string;
          created_at: string;
        };
        Insert: {
          event_id: string;
          market_id: string;
          mode?: string;
          previous_state_hash?: string | null;
          new_state_hash: string;
          reason_codes?: string[];
          payload: unknown;
          occurred_at: string;
          created_at?: string;
        };
        Update: {
          event_id?: string;
          market_id?: string;
          mode?: string;
          previous_state_hash?: string | null;
          new_state_hash?: string;
          reason_codes?: string[];
          payload?: unknown;
          occurred_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // Hand-added ahead of codegen — Master Brain Phase 5. See
      // supabase/migrations/20260822000000_master_brain_asset_state_shadow.sql.
      // NOT applied to any remote project — this migration is local-only.
      master_brain_shadow_asset_state: {
        Row: {
          symbol: string;
          mode: string;
          asset_class: string;
          archetype_label: string;
          trend_alignment: string;
          momentum_state: string;
          relative_strength_state: string;
          reliability_band: string;
          state_hash: string;
          payload: unknown;
          evaluated_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          symbol: string;
          mode?: string;
          asset_class: string;
          archetype_label: string;
          trend_alignment: string;
          momentum_state: string;
          relative_strength_state: string;
          reliability_band: string;
          state_hash: string;
          payload: unknown;
          evaluated_at: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          symbol?: string;
          mode?: string;
          asset_class?: string;
          archetype_label?: string;
          trend_alignment?: string;
          momentum_state?: string;
          relative_strength_state?: string;
          reliability_band?: string;
          state_hash?: string;
          payload?: unknown;
          evaluated_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      master_brain_shadow_asset_state_history: {
        Row: {
          event_id: string;
          symbol: string;
          mode: string;
          previous_state_hash: string | null;
          new_state_hash: string;
          reason_codes: string[];
          payload: unknown;
          occurred_at: string;
          created_at: string;
        };
        Insert: {
          event_id: string;
          symbol: string;
          mode?: string;
          previous_state_hash?: string | null;
          new_state_hash: string;
          reason_codes?: string[];
          payload: unknown;
          occurred_at: string;
          created_at?: string;
        };
        Update: {
          event_id?: string;
          symbol?: string;
          mode?: string;
          previous_state_hash?: string | null;
          new_state_hash?: string;
          reason_codes?: string[];
          payload?: unknown;
          occurred_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // Hand-added ahead of codegen — Market Intelligence V2 Phase 10. See
      // supabase/migrations/20260813030000_outcome_evaluation_persistence.sql.
      outcome_evaluations: {
        Row: {
          radar_situation_id: string;
          symbol: string;
          status: string;
          direction_outcome: string;
          payload: unknown;
          evaluated_at: string;
        };
        Insert: {
          radar_situation_id: string;
          symbol: string;
          status: string;
          direction_outcome: string;
          payload: unknown;
          evaluated_at: string;
        };
        Update: {
          radar_situation_id?: string;
          symbol?: string;
          status?: string;
          direction_outcome?: string;
          payload?: unknown;
          evaluated_at?: string;
        };
        Relationships: [];
      };
      orchestration_jobs: {
        Row: {
          job_id: string;
          job_type: OrchestrationJobTypeRow;
          scope_kind: string;
          user_id: string | null;
          status: OrchestrationJobStatusRow;
          priority: number;
          due_at: string;
          attempt_count: number;
          lease_owner: string | null;
          lease_expires_at: string | null;
          definition: unknown;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          job_id: string;
          job_type: OrchestrationJobTypeRow;
          scope_kind: string;
          user_id?: string | null;
          status: OrchestrationJobStatusRow;
          priority: number;
          due_at: string;
          attempt_count: number;
          lease_owner?: string | null;
          lease_expires_at?: string | null;
          definition: unknown;
          created_at: string;
          updated_at: string;
        };
        Update: {
          job_id?: string;
          job_type?: OrchestrationJobTypeRow;
          scope_kind?: string;
          user_id?: string | null;
          status?: OrchestrationJobStatusRow;
          priority?: number;
          due_at?: string;
          attempt_count?: number;
          lease_owner?: string | null;
          lease_expires_at?: string | null;
          definition?: unknown;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      orchestration_runs: {
        Row: {
          run_id: string;
          job_id: string;
          status: OrchestrationRunStatusRow;
          started_at: string;
          completed_at: string;
          payload: unknown;
          created_at: string;
        };
        Insert: {
          run_id: string;
          job_id: string;
          status: OrchestrationRunStatusRow;
          started_at: string;
          completed_at: string;
          payload: unknown;
          created_at?: string;
        };
        Update: {
          run_id?: string;
          job_id?: string;
          status?: OrchestrationRunStatusRow;
          started_at?: string;
          completed_at?: string;
          payload?: unknown;
          created_at?: string;
        };
        Relationships: [];
      };
      cheap_watch_snapshots: {
        Row: {
          scope_key: string;
          captured_at: string;
          payload: unknown;
          updated_at: string;
        };
        Insert: {
          scope_key: string;
          captured_at: string;
          payload: unknown;
          updated_at: string;
        };
        Update: {
          scope_key?: string;
          captured_at?: string;
          payload?: unknown;
          updated_at?: string;
        };
        Relationships: [];
      };
      // Hand-added ahead of codegen — Position Protection & Decision
      // Tracking V1. See
      // supabase/migrations/20260814040000_decision_tracking_persistence.sql.
      // NOT applied to the shared/linked Supabase project (see that
      // migration's own header comment) — every repository.ts method fails
      // at query time until it is, and service.ts's own try/catch degrades
      // decision tracking to non-persisted (never a thrown error).
      decision_snapshots: {
        Row: {
          user_id: string;
          symbol: string;
          version: number;
          action: HumanActionRow;
          owned: boolean;
          thesis_health_state: string;
          observed_at: string;
          payload: unknown;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          symbol: string;
          version: number;
          action: HumanActionRow;
          owned: boolean;
          thesis_health_state: string;
          observed_at: string;
          payload: unknown;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          symbol?: string;
          version?: number;
          action?: HumanActionRow;
          owned?: boolean;
          thesis_health_state?: string;
          observed_at?: string;
          payload?: unknown;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      decision_events: {
        Row: {
          user_id: string;
          event_id: string;
          symbol: string;
          occurred_at: string;
          from_action: HumanActionRow | null;
          to_action: HumanActionRow;
          severity: DecisionEventSeverityRow;
          payload: unknown;
          created_at: string;
        };
        Insert: {
          user_id: string;
          event_id: string;
          symbol: string;
          occurred_at: string;
          from_action?: HumanActionRow | null;
          to_action: HumanActionRow;
          severity: DecisionEventSeverityRow;
          payload: unknown;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          event_id?: string;
          symbol?: string;
          occurred_at?: string;
          from_action?: HumanActionRow | null;
          to_action?: HumanActionRow;
          severity?: DecisionEventSeverityRow;
          payload?: unknown;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      increment_fmp_usage: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      // Hand-added ahead of codegen — Master Brain Phase 3.1. See
      // supabase/migrations/20260820010000_master_brain_shadow_atomic_upsert.sql.
      upsert_master_brain_shadow_setup_state: {
        Args: {
          p_symbol: string;
          p_mode: string;
          p_direction: string;
          p_strength_score: number;
          p_strength_band: string;
          p_time_horizon: string;
          p_state_hash: string;
          p_payload: unknown;
          p_evaluated_at: string;
        };
        Returns: boolean;
      };
      // Hand-added ahead of codegen — Master Brain Phase 4. See
      // supabase/migrations/20260821000000_master_brain_market_state_shadow.sql.
      // NOT applied to any remote project — this migration is local-only.
      upsert_master_brain_shadow_market_state: {
        Args: {
          p_market_id: string;
          p_mode: string;
          p_index_symbol: string;
          p_regime_label: string;
          p_risk_appetite: string;
          p_volatility_band: string;
          p_breadth_state: string;
          p_state_hash: string;
          p_payload: unknown;
          p_evaluated_at: string;
        };
        Returns: boolean;
      };
      // Hand-added ahead of codegen — Master Brain Phase 5. See
      // supabase/migrations/20260822000000_master_brain_asset_state_shadow.sql.
      // NOT applied to any remote project — this migration is local-only.
      upsert_master_brain_shadow_asset_state: {
        Args: {
          p_symbol: string;
          p_mode: string;
          p_asset_class: string;
          p_archetype_label: string;
          p_trend_alignment: string;
          p_momentum_state: string;
          p_relative_strength_state: string;
          p_reliability_band: string;
          p_state_hash: string;
          p_payload: unknown;
          p_evaluated_at: string;
        };
        Returns: boolean;
      };
      consume_ai_chat_credit: {
        Args: {
          p_amount?: number;
          p_reason?: string | null;
          p_chat_message_id?: string | null;
        };
        Returns: { success: boolean; balance: number }[];
      };
      refund_ai_chat_credit: {
        Args: {
          p_amount?: number;
          p_reason?: string | null;
          p_chat_message_id?: string | null;
        };
        Returns: number;
      };
      grant_ai_chat_credits: {
        Args: {
          p_user_id: string;
          p_amount: number;
          p_reason?: string | null;
        };
        Returns: number;
      };
      open_position: {
        Args: {
          p_portfolio_id: string;
          p_symbol: string;
          p_name: string;
          p_asset_type: AssetType;
          p_quantity: number;
          p_execution_price: number;
          p_opened_at: string;
          p_currency?: string;
          p_current_price?: number | null;
          p_recommendation_event_id?: string | null;
          p_recommended_amount?: number | null;
        };
        Returns: {
          success: boolean;
          error_code: string | null;
          holding_id: string | null;
          quantity: number | null;
          purchase_price: number | null;
          cash_balance: number | null;
          transaction_id: string | null;
        }[];
      };
      add_to_position: {
        Args: {
          p_portfolio_id: string;
          p_symbol: string;
          p_quantity: number;
          p_execution_price: number;
          p_transaction_date: string;
          p_current_price?: number | null;
          p_recommendation_event_id?: string | null;
          p_recommended_amount?: number | null;
        };
        Returns: {
          success: boolean;
          error_code: string | null;
          holding_id: string | null;
          quantity: number | null;
          purchase_price: number | null;
          cash_balance: number | null;
          transaction_id: string | null;
        }[];
      };
      reduce_position: {
        Args: {
          p_portfolio_id: string;
          p_symbol: string;
          p_quantity: number;
          p_execution_price: number;
          p_transaction_date: string;
          p_recommendation_event_id?: string | null;
          p_recommended_amount?: number | null;
        };
        Returns: {
          success: boolean;
          error_code: string | null;
          holding_id: string | null;
          quantity: number | null;
          purchase_price: number | null;
          cash_balance: number | null;
          realized_pnl: number | null;
          transaction_id: string | null;
        }[];
      };
      close_position: {
        Args: {
          p_portfolio_id: string;
          p_symbol: string;
          p_execution_price: number;
          p_transaction_date: string;
          p_recommendation_event_id?: string | null;
          p_recommended_amount?: number | null;
        };
        Returns: {
          success: boolean;
          error_code: string | null;
          holding_id: string | null;
          quantity: number | null;
          purchase_price: number | null;
          cash_balance: number | null;
          realized_pnl: number | null;
          transaction_id: string | null;
        }[];
      };
      correct_position: {
        Args: {
          p_portfolio_id: string;
          p_symbol: string;
          p_quantity: number;
          p_purchase_price: number;
          p_opened_at?: string | null;
        };
        Returns: {
          success: boolean;
          error_code: string | null;
          holding_id: string | null;
          quantity: number | null;
          purchase_price: number | null;
          correction_id: string | null;
        }[];
      };
    };
    Enums: {
      admin_role: AdminRole;
      profile_status: ProfileStatus;
      asset_type: AssetType;
      alert_rule_category: AlertRuleCategory;
      notification_method: NotificationMethod;
      notification_type: NotificationType;
      ai_chat_credit_transaction_type: AiChatCreditTransactionType;
      ai_chat_message_role: AiChatMessageRole;
      memory_type: MemoryType;
      memory_scope_kind: MemoryScopeKind;
      memory_source: MemorySourceRow;
      memory_confidence_basis: MemoryConfidenceBasisRow;
      memory_status: MemoryStatusRow;
      memory_conflict_kind: MemoryConflictKindRow;
      memory_conflict_resolution_rule: MemoryConflictResolutionRuleRow;
      memory_link_kind: MemoryLinkKind;
      memory_access_action: MemoryAccessActionRow;
      memory_feedback_signal: MemoryFeedbackSignal;
      reasoning_mode: ReasoningModeRow;
      reasoning_result_status: ReasoningResultStatusRow;
      reasoning_confidence_tier: ReasoningConfidenceTierRow;
      reasoning_feedback_type: ReasoningFeedbackTypeRow;
      account_deletion_status: AccountDeletionStatus;
      legal_document_type: LegalDocumentType;
      experiment_status: ExperimentStatus;
      experiment_variant_kind: ExperimentVariantKind;
      market_trend_regime: MarketTrendRegime;
      market_volatility_regime: MarketVolatilityRegime;
      portfolio_transaction_kind: PortfolioTransactionKind;
    };
    CompositeTypes: Record<string, never>;
  };
};
