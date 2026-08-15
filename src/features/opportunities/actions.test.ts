import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));
vi.mock("@/features/feature-flags/service", () => ({ isFeatureFlagEnabled: vi.fn() }));
vi.mock("@/features/opportunities/service", () => ({ getOpportunitiesFeedForUser: vi.fn() }));

import { resolveSession } from "@/lib/session";
import { isFeatureFlagEnabled } from "@/features/feature-flags/service";
import { getOpportunitiesFeedForUser } from "@/features/opportunities/service";
import { getOpportunitiesFeedAction } from "@/features/opportunities/actions";
import { USER_DISCOVERY_ROLLOUT_FLAG_KEY } from "@/features/feature-flags/keys";

const mockedResolveSession = vi.mocked(resolveSession);
const mockedFlag = vi.mocked(isFeatureFlagEnabled);
const mockedGetFeed = vi.mocked(getOpportunitiesFeedForUser);

const USER = { id: "user-1", email: "u@example.com" } as never;
const SUPABASE = {} as never;

beforeEach(() => {
  mockedResolveSession.mockReset();
  mockedFlag.mockReset();
  mockedGetFeed.mockReset();
});

describe("getOpportunitiesFeedAction — rollout gating (Phase 34/35)", () => {
  it("2. an unauthenticated, non-preview caller never reaches the service — NOT_ELIGIBLE, no flag check", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: false, supabase: SUPABASE });

    const result = await getOpportunitiesFeedAction();

    expect(result).toEqual({ status: "NOT_ELIGIBLE" });
    expect(mockedFlag).not.toHaveBeenCalled();
    expect(mockedGetFeed).not.toHaveBeenCalled();
  });

  it("2. an authenticated but rollout-ineligible user gets NOT_ELIGIBLE — the service is never called, so it can never leak discovery data", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: SUPABASE });
    mockedFlag.mockResolvedValue(false);

    const result = await getOpportunitiesFeedAction();

    expect(result).toEqual({ status: "NOT_ELIGIBLE" });
    expect(mockedFlag).toHaveBeenCalledWith(
      expect.objectContaining({ key: USER_DISCOVERY_ROLLOUT_FLAG_KEY, userId: "user-1" }),
    );
    expect(mockedGetFeed).not.toHaveBeenCalled();
  });

  it("3. an eligible user reaches the real service, scoped to their own userId", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: SUPABASE });
    mockedFlag.mockResolvedValue(true);
    mockedGetFeed.mockResolvedValue({
      status: "OK",
      items: [],
      nextCursor: null,
      totalMatching: 0,
      featured: null,
      scanStatus: { scannedCount: 0, activeCount: 0, lastScannedAt: null, isStale: false },
    });

    const result = await getOpportunitiesFeedAction({ scope: "BROADER" });

    expect(result.status).toBe("OK");
    // Action-First UX V1 — a 3rd (`repositories`) and 4th (`humanActionContext`)
    // arg are now always passed; `humanActionContext` resolves to `undefined`
    // here since the mocked `{}` Supabase client can't service a real
    // profile/holdings query (caught by `loadHumanActionContextSafely`).
    // Production Decision Consistency Fix Phase 25 — a 5th
    // (`snapshotsBySymbol`) arg is now always passed too; it degrades to an
    // empty Map here for the same reason (no real request-scoped Supabase
    // client for `getDecisionTrackingRepository` to use).
    expect(mockedGetFeed).toHaveBeenCalledWith("user-1", { scope: "BROADER" }, undefined, undefined, new Map());
  });

  it("dev-preview is treated as eligible (harmless — no real rollout row exists for it, and it never reaches production)", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: SUPABASE });
    mockedGetFeed.mockResolvedValue({
      status: "OK",
      items: [],
      nextCursor: null,
      totalMatching: 0,
      featured: null,
      scanStatus: { scannedCount: 0, activeCount: 0, lastScannedAt: null, isStale: false },
    });

    const result = await getOpportunitiesFeedAction();

    expect(result.status).toBe("OK");
    expect(mockedFlag).not.toHaveBeenCalled();
    expect(mockedGetFeed).toHaveBeenCalledWith("dev-preview", {});
  });
});
