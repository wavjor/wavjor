import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMarketDataHealth, type MarketDataHealth } from "@/lib/market-data";
import { getAiProviderStatus, type AiProviderStatus } from "@/features/ai-analysis/service";
import type { AdminRole, ProfileStatus, SubscriptionPlan } from "@/types/database.types";

export type AdminUserRow = {
  id: string;
  email: string;
  createdAt: string;
  adminRole: AdminRole | null;
  plan: SubscriptionPlan;
  status: ProfileStatus;
};

const USERS_PAGE_SIZE = 200;
const MAX_PAGES = 10; // 2,000 users — a real pagination UI is a follow-up if this app outgrows it.

/**
 * Merges `auth.users` (email/created_at — not exposed via the public schema
 * / PostgREST, only through the GoTrue admin API) with `profiles`
 * (admin_role/plan/status). Uses the service-role client for both halves:
 * `auth.admin.listUsers()` always requires it, and reading every profile
 * row this way (rather than the caller's own RLS-bound client, which staff
 * could also use here since `profiles_select_own_or_staff` allows it) keeps
 * this module's data access consistent with `actions.ts`'s writes, which
 * must use the service-role client since there's no staff-write policy.
 */
export async function getUsersWithProfiles(): Promise<AdminUserRow[]> {
  const supabase = createAdminClient();

  const authUsers: { id: string; email: string; createdAt: string }[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: USERS_PAGE_SIZE });
    if (error || !data?.users?.length) break;
    for (const user of data.users) {
      authUsers.push({ id: user.id, email: user.email ?? "—", createdAt: user.created_at });
    }
    if (data.users.length < USERS_PAGE_SIZE) break;
  }

  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, admin_role, plan, status");
  const profileById = new Map((profileRows ?? []).map((row) => [row.id, row]));

  return authUsers
    .map((user): AdminUserRow => {
      const profile = profileById.get(user.id);
      return {
        id: user.id,
        email: user.email,
        createdAt: user.createdAt,
        adminRole: profile?.admin_role ?? null,
        plan: profile?.plan ?? "free",
        status: profile?.status ?? "active",
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export type AdminFeatureFlagRow = {
  key: string;
  description: string | null;
  isEnabled: boolean;
  rolloutPercentage: number;
  targetPlans: string[];
  targetUserIds: string[];
  updatedAt: string;
};

/**
 * Analytics/Release Control V1 (Phase 18) — every `feature_flags` row.
 * Before this, the only way to see (let alone create) a flag was direct SQL
 * against production — `feature-flags/keys.ts`'s own doc comment notes a
 * flag key evaluates to `false` (safe default) until an operator explicitly
 * creates+enables its row; this is the one place that's now possible from
 * inside the app.
 */
export async function getFeatureFlags(): Promise<AdminFeatureFlagRow[]> {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("feature_flags")
    .select("key, description, is_enabled, rollout_percentage, target_plans, target_user_ids, updated_at")
    .order("key", { ascending: true });

  return (data ?? []).map((row) => ({
    key: row.key,
    description: row.description,
    isEnabled: row.is_enabled,
    rolloutPercentage: row.rollout_percentage,
    targetPlans: row.target_plans ?? [],
    targetUserIds: row.target_user_ids ?? [],
    updatedAt: row.updated_at,
  }));
}

export type AdminOverviewStats = {
  totalUsers: number;
  planDistribution: Record<SubscriptionPlan, number>;
  staffCount: number;
  fmpDailyUsage: { date: string; count: number } | null;
  marketDataHealth: MarketDataHealth;
  aiProviderStatus: AiProviderStatus;
};

/**
 * `fmp_daily_usage` is a global (not per-user) counter — see the scoping
 * decision recorded in `increment_fmp_usage()`'s migration comment. If
 * nothing incremented it yet today, the stored row still holds yesterday's
 * (or older) date/count; that's treated as "0 today" here rather than
 * shown stale.
 */
export async function getAdminOverviewStats(): Promise<AdminOverviewStats> {
  const supabase = createAdminClient();

  const [{ count: totalUsers }, { data: planRows }, { data: usageRow }] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("profiles").select("plan, admin_role"),
    supabase.from("system_settings").select("value").eq("key", "fmp_daily_usage").maybeSingle(),
  ]);

  const planDistribution: Record<SubscriptionPlan, number> = { free: 0, pro: 0, enterprise: 0 };
  let staffCount = 0;
  for (const row of planRows ?? []) {
    planDistribution[row.plan] = (planDistribution[row.plan] ?? 0) + 1;
    if (row.admin_role) staffCount += 1;
  }

  let fmpDailyUsage: AdminOverviewStats["fmpDailyUsage"] = null;
  const usageValue = usageRow?.value as { date?: string; count?: number } | null | undefined;
  if (usageValue?.date && typeof usageValue.count === "number") {
    const today = new Date().toISOString().slice(0, 10);
    fmpDailyUsage = {
      date: usageValue.date,
      count: usageValue.date === today ? usageValue.count : 0,
    };
  }

  return {
    totalUsers: totalUsers ?? 0,
    planDistribution,
    staffCount,
    fmpDailyUsage,
    marketDataHealth: getMarketDataHealth(),
    aiProviderStatus: getAiProviderStatus(),
  };
}
