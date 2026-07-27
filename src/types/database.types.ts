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
          cash_balance: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name?: string;
          cash_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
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
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          two_factor_enabled?: boolean;
          email_alerts_ai?: boolean;
          alert_preferences?: Record<string, boolean>;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          two_factor_enabled?: boolean;
          email_alerts_ai?: boolean;
          alert_preferences?: Record<string, boolean>;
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
          created_at?: string;
          updated_at?: string;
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
    };
    Enums: {
      admin_role: AdminRole;
      profile_status: ProfileStatus;
      asset_type: AssetType;
      alert_rule_category: AlertRuleCategory;
      notification_method: NotificationMethod;
    };
    CompositeTypes: Record<string, never>;
  };
};
