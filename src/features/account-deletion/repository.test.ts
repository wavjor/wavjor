import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

import { createAdminClient } from "@/lib/supabase/admin";
import { runCleanupForDueUsers } from "@/features/account-deletion/repository";

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * Cross-user / global-data safety: `runCleanupForDueUsers` must only ever
 * (a) query `profiles` filtered to `pending_deletion` rows whose deadline
 * has passed, (b) call `auth.admin.deleteUser` for exactly those rows —
 * never touch a shared/global table (`outcome_evaluations`,
 * `global_candidates`, `feature_flags`, etc.) and never process a row
 * that isn't due yet.
 */
describe("runCleanupForDueUsers — cross-user & global-data safety", () => {
  it("only deletes users whose deletion_status/deletion_effective_at query actually returned them, never a hardcoded/global set", async () => {
    const fromCalls: string[] = [];
    const deleteUser = vi.fn(() => Promise.resolve({ error: null }));
    const auditUpdate = vi.fn(() => ({
      eq: () => ({ is: () => Promise.resolve({ error: null }) }),
    }));

    vi.mocked(createAdminClient).mockReturnValue({
      from: (table: string) => {
        fromCalls.push(table);
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                lte: () => ({
                  limit: () => Promise.resolve({ data: [{ id: "due-user-1" }, { id: "due-user-2" }] }),
                }),
              }),
            }),
          };
        }
        if (table === "account_deletion_audit") {
          return { update: auditUpdate };
        }
        throw new Error(`unexpected table access in cleanup job: ${table}`);
      },
      auth: { admin: { deleteUser } },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const result = await runCleanupForDueUsers("2026-09-14T12:00:00.000Z");

    expect(fromCalls).toEqual(["profiles", "account_deletion_audit", "account_deletion_audit"]);
    expect(deleteUser).toHaveBeenCalledTimes(2);
    expect(deleteUser).toHaveBeenCalledWith("due-user-1");
    expect(deleteUser).toHaveBeenCalledWith("due-user-2");
    expect(result.processedUserIds).toEqual(["due-user-1", "due-user-2"]);
    expect(result.errors).toEqual([]);
  });

  it("records a failed deleteUser call as an error, never silently drops it or retries against another user", async () => {
    const deleteUser = vi.fn(() => Promise.resolve({ error: { message: "auth service unavailable" } }));

    vi.mocked(createAdminClient).mockReturnValue({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({ lte: () => ({ limit: () => Promise.resolve({ data: [{ id: "user-x" }] }) }) }),
            }),
          };
        }
        return { update: () => ({ eq: () => ({ is: () => Promise.resolve({ error: null }) }) }) };
      },
      auth: { admin: { deleteUser } },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const result = await runCleanupForDueUsers("2026-09-14T12:00:00.000Z");

    expect(result.processedUserIds).toEqual([]);
    expect(result.errors).toEqual([{ userId: "user-x", message: "auth service unavailable" }]);
  });

  it("processes zero users when nothing is due — never a fabricated/default deletion", async () => {
    vi.mocked(createAdminClient).mockReturnValue({
      from: () => ({
        select: () => ({ eq: () => ({ lte: () => ({ limit: () => Promise.resolve({ data: [] }) }) }) }),
      }),
      auth: { admin: { deleteUser: vi.fn() } },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const result = await runCleanupForDueUsers("2026-09-14T12:00:00.000Z");

    expect(result).toEqual({ processedUserIds: [], errors: [] });
  });
});
