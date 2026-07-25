/**
 * Hand-authored to match supabase/migrations/*.sql until a real project is
 * linked and this is replaced by `supabase gen types typescript`.
 */

export type AdminRole = "support" | "billing_admin" | "admin" | "super_admin";
export type ProfileStatus = "active" | "suspended";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          avatar_url: string | null;
          plan: string;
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
          plan?: string;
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
          plan?: string;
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
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      admin_role: AdminRole;
      profile_status: ProfileStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
