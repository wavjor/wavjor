import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));
vi.mock("@/lib/admin/guard", () => ({ requirePanelAdmin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/account-deletion/repository", () => ({
  getAccountDeletionState: vi.fn(),
  requestDeletion: vi.fn(),
  cancelDeletion: vi.fn(),
  listPendingDeletions: vi.fn(),
  listAuditHistory: vi.fn(),
  runCleanupForDueUsers: vi.fn(),
}));

import { resolveSession } from "@/lib/session";
import { requirePanelAdmin } from "@/lib/admin/guard";
import {
  cancelDeletion,
  getAccountDeletionState,
  requestDeletion,
  runCleanupForDueUsers,
} from "@/features/account-deletion/repository";
import {
  cancelAccountDeletion,
  requestAccountDeletion,
  runAccountDeletionCleanup,
} from "@/features/account-deletion/actions";

const USER = { id: "user-1", email: "real-user@wavjor.test" };
const SUPABASE = {} as never;

function mockSession(overrides: Partial<{ user: typeof USER | null; isPreview: boolean }> = {}) {
  vi.mocked(resolveSession).mockResolvedValue({
    user: overrides.user === undefined ? USER : overrides.user,
    isPreview: overrides.isPreview ?? false,
    supabase: SUPABASE,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("requestAccountDeletion — cross-user & confirmation safety", () => {
  it("rejects a request when the typed confirmation email doesn't match the real session email", async () => {
    mockSession();
    vi.mocked(getAccountDeletionState).mockResolvedValue({
      status: "active",
      requestedAt: null,
      effectiveAt: null,
      cancelledAt: null,
    });

    const result = await requestAccountDeletion({ confirmEmail: "attacker@evil.test" });

    expect(result).toEqual({ error: expect.any(String) });
    expect(requestDeletion).not.toHaveBeenCalled();
  });

  it("never trusts a client-supplied user id — always derives the target user from the verified session", async () => {
    mockSession();
    vi.mocked(getAccountDeletionState).mockResolvedValue({
      status: "active",
      requestedAt: null,
      effectiveAt: null,
      cancelledAt: null,
    });

    await requestAccountDeletion({ confirmEmail: USER.email });

    expect(requestDeletion).toHaveBeenCalledWith(
      SUPABASE,
      expect.objectContaining({ userId: USER.id, email: USER.email }),
    );
  });

  it("rejects a second request while one is already pending", async () => {
    mockSession();
    vi.mocked(getAccountDeletionState).mockResolvedValue({
      status: "pending_deletion",
      requestedAt: "2026-08-01T00:00:00.000Z",
      effectiveAt: "2026-08-31T00:00:00.000Z",
      cancelledAt: null,
    });

    const result = await requestAccountDeletion({ confirmEmail: USER.email });

    expect(result).toEqual({ error: expect.any(String) });
    expect(requestDeletion).not.toHaveBeenCalled();
  });

  it("rejects entirely for an unauthenticated, non-preview caller", async () => {
    mockSession({ user: null, isPreview: false });

    const result = await requestAccountDeletion({ confirmEmail: "x@x.test" });

    expect(result).toEqual({ error: expect.any(String) });
    expect(requestDeletion).not.toHaveBeenCalled();
  });

  it("never pretends to succeed in dev-preview mode (unlike most Settings actions) — deletion must never be a silent no-op", async () => {
    mockSession({ user: null, isPreview: true });

    const result = await requestAccountDeletion({ confirmEmail: "x@x.test" });

    expect(result).toEqual({ error: expect.any(String) });
  });
});

describe("cancelAccountDeletion — cancel-before-deadline", () => {
  it("succeeds while status is pending_deletion, regardless of how close the deadline is", async () => {
    mockSession();
    vi.mocked(getAccountDeletionState).mockResolvedValue({
      status: "pending_deletion",
      requestedAt: "2026-08-01T00:00:00.000Z",
      // Deadline is one second away — still cancellable; only the cleanup
      // job's own execution (not the calendar date) ends the window.
      effectiveAt: "2026-08-15T00:00:01.000Z",
      cancelledAt: null,
    });

    const result = await cancelAccountDeletion();

    expect(result).toEqual({ success: true });
    expect(cancelDeletion).toHaveBeenCalledWith(SUPABASE, expect.objectContaining({ userId: USER.id }));
  });

  it("rejects when there is nothing pending to cancel", async () => {
    mockSession();
    vi.mocked(getAccountDeletionState).mockResolvedValue({
      status: "active",
      requestedAt: null,
      effectiveAt: null,
      cancelledAt: null,
    });

    const result = await cancelAccountDeletion();

    expect(result).toEqual({ error: expect.any(String) });
    expect(cancelDeletion).not.toHaveBeenCalled();
  });
});

describe("runAccountDeletionCleanup — admin safety", () => {
  it("rejects a plain 'admin' role — only super_admin may run real deletion", async () => {
    vi.mocked(requirePanelAdmin).mockResolvedValue({ userId: "a1", email: "a@wavjor.test", adminRole: "admin" });

    const result = await runAccountDeletionCleanup();

    expect(result).toEqual({ error: expect.any(String) });
    expect(runCleanupForDueUsers).not.toHaveBeenCalled();
  });

  it("runs for a super_admin and reports processed/error counts", async () => {
    vi.mocked(requirePanelAdmin).mockResolvedValue({ userId: "a1", email: "a@wavjor.test", adminRole: "super_admin" });
    vi.mocked(runCleanupForDueUsers).mockResolvedValue({
      processedUserIds: ["u1", "u2"],
      errors: [{ userId: "u3", message: "boom" }],
    });

    const result = await runAccountDeletionCleanup();

    expect(result).toEqual({ success: true, processedCount: 2, errorCount: 1 });
  });
});
