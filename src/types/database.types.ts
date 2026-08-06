/**
 * Hand-authored to match supabase/migrations/*.sql until a real project is
 * linked and this is replaced by `supabase gen types typescript`.
 */

export type AdminRole = "support" | "billing_admin" | "admin" | "super_admin";
export type ProfileStatus = "active" | "suspended";
export type SubscriptionPlan = "free" | "pro" | "enterprise";
export type AssetType = "equity" | "crypto" | "commodity" | "cash";
export type AlertRuleCategory = "price" | "portfolio-risk";
export type NotificationMethod = "push" | "email" | "sms";
export type AlertType = "price_above" | "price_below" | "percent_change";
export type NotificationType = "price_alert" | "system";
export type PreferredCurrency = "USD" | "TRY";
export type InvestmentInterest = "stocks" | "etfs" | "crypto" | "forex" | "commodities" | "indices";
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
          created_at?: string;
          updated_at?: string;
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
          created_at?: string;
          updated_at?: string;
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
    };
    Views: Record<string, never>;
    Functions: {
      increment_fmp_usage: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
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
    };
    CompositeTypes: Record<string, never>;
  };
};
