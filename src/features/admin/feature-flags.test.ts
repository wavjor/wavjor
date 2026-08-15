import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin/guard", () => ({ requirePanelAdmin: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { requirePanelAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { upsertFeatureFlag } from "@/features/admin/actions";
import { getFeatureFlags } from "@/features/admin/data";

const ADMIN = { userId: "admin-1", email: "staff@wavjor.test", adminRole: "admin" as const };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getFeatureFlags", () => {
  it("maps every column to the camelCase admin row shape", async () => {
    vi.mocked(createAdminClient).mockReturnValue({
      from: () => ({
        select: () => ({
          order: () =>
            Promise.resolve({
              data: [
                {
                  key: "my_flag",
                  description: "desc",
                  is_enabled: true,
                  rollout_percentage: 50,
                  target_plans: ["pro"],
                  target_user_ids: ["u1"],
                  updated_at: "2026-08-15T00:00:00.000Z",
                },
              ],
            }),
        }),
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const result = await getFeatureFlags();

    expect(result).toEqual([
      {
        key: "my_flag",
        description: "desc",
        isEnabled: true,
        rolloutPercentage: 50,
        targetPlans: ["pro"],
        targetUserIds: ["u1"],
        updatedAt: "2026-08-15T00:00:00.000Z",
      },
    ]);
  });
});

describe("upsertFeatureFlag", () => {
  it("inserts a new row with created_by when the key doesn't exist yet", async () => {
    vi.mocked(requirePanelAdmin).mockResolvedValue(ADMIN);
    const insert = vi.fn(() => Promise.resolve({ error: null }));
    vi.mocked(createAdminClient).mockReturnValue({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }) }),
        insert,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const result = await upsertFeatureFlag({
      key: "new_flag",
      isEnabled: false,
      rolloutPercentage: 0,
      targetPlans: [],
      targetUserIds: [],
    });

    expect(result).toEqual({ success: true });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ key: "new_flag", created_by: "admin-1" }));
  });

  it("updates without touching created_by when the key already exists", async () => {
    vi.mocked(requirePanelAdmin).mockResolvedValue(ADMIN);
    const update = vi.fn((_payload: Record<string, unknown>) => ({ eq: () => Promise.resolve({ error: null }) }));
    vi.mocked(createAdminClient).mockReturnValue({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { key: "existing_flag" } }) }) }),
        update,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const result = await upsertFeatureFlag({
      key: "existing_flag",
      isEnabled: true,
      rolloutPercentage: 25,
      targetPlans: [],
      targetUserIds: [],
    });

    expect(result).toEqual({ success: true });
    const [payload] = update.mock.calls[0];
    expect(payload).not.toHaveProperty("created_by");
    expect(payload).not.toHaveProperty("key");
  });

  it("rejects an invalid key without ever reaching the database", async () => {
    const result = await upsertFeatureFlag({
      key: "Not Valid!",
      isEnabled: false,
      rolloutPercentage: 0,
      targetPlans: [],
      targetUserIds: [],
    });

    expect(result).toEqual({ error: expect.any(String) });
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
