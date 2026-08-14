import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));
vi.mock("@/features/background-orchestration/persistence", () => ({
  getLastSuccessfulUserEvaluationAtForProduction: vi.fn(),
}));

import { resolveSession } from "@/lib/session";
import { getLastSuccessfulUserEvaluationAtForProduction } from "@/features/background-orchestration/persistence";
import {
  getServerMarketStatusForUser,
  getServerWavjorActivityStatus,
} from "@/features/always-on-status/service";

const mockedResolveSession = vi.mocked(resolveSession);
const mockedGetHeartbeat = vi.mocked(getLastSuccessfulUserEvaluationAtForProduction);

const USER = { id: "user-1", email: "u@example.com" } as never;

beforeEach(() => {
  mockedResolveSession.mockReset();
  mockedGetHeartbeat.mockReset();
});

describe("getServerWavjorActivityStatus", () => {
  it("no session (unauthenticated) — UNAVAILABLE, never a fabricated heartbeat", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: false, supabase: {} as never });
    const status = await getServerWavjorActivityStatus();
    expect(status.state).toBe("UNAVAILABLE");
    expect(mockedGetHeartbeat).not.toHaveBeenCalled();
  });

  it("dev-preview (no real user) — UNAVAILABLE, never a fabricated heartbeat", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });
    const status = await getServerWavjorActivityStatus();
    expect(status.state).toBe("UNAVAILABLE");
    expect(mockedGetHeartbeat).not.toHaveBeenCalled();
  });

  it("a real session reads the heartbeat scoped to that exact user id — never a client-suppliable id", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: {} as never });
    mockedGetHeartbeat.mockResolvedValue("2026-08-14T11:58:00.000Z");
    await getServerWavjorActivityStatus();
    expect(mockedGetHeartbeat).toHaveBeenCalledWith("user-1");
  });

  it("derives a real ACTIVE status from a fresh heartbeat", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: {} as never });
    mockedGetHeartbeat.mockResolvedValue(new Date().toISOString());
    const status = await getServerWavjorActivityStatus();
    expect(status.state).toBe("ACTIVE");
  });

  it("a user who has never been evaluated gets UNAVAILABLE, not a fabricated ACTIVE state", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: {} as never });
    mockedGetHeartbeat.mockResolvedValue(null);
    const status = await getServerWavjorActivityStatus();
    expect(status.state).toBe("UNAVAILABLE");
  });
});

describe("getServerMarketStatusForUser", () => {
  function supabaseWith(portfolioIds: string[], watchlistCount: number, holdingAssetTypes: string[]) {
    return {
      from: (table: string) => {
        if (table === "portfolios") {
          return { select: () => ({ eq: async () => ({ data: portfolioIds.map((id) => ({ id })) }) }) };
        }
        if (table === "watchlist_items") {
          return { select: () => ({ eq: async () => ({ count: watchlistCount }) }) };
        }
        if (table === "portfolio_holdings") {
          return { select: () => ({ in: async () => ({ data: holdingAssetTypes.map((t) => ({ asset_type: t })) }) }) };
        }
        throw new Error(`unexpected table in test: ${table}`);
      },
    } as never;
  }

  it("unauthenticated/dev-preview gets real session status but no tailored copy", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });
    const result = await getServerMarketStatusForUser();
    expect(result.copy).toBeNull();
    expect(result.sessions.length).toBeGreaterThan(0);
  });

  it("a user with no holdings/watchlist gets omitted copy (nothing to be relevant to yet)", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseWith([], 0, []),
    });
    const result = await getServerMarketStatusForUser();
    expect(result.copy).toBeNull();
  });

  it("a user with only crypto holdings gets crypto-prioritized copy", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseWith(["p1"], 0, ["crypto", "crypto"]),
    });
    const result = await getServerMarketStatusForUser();
    expect(result.copy).toBe("Crypto trading");
  });

  it("a user with mixed holdings gets the dual-venue line", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseWith(["p1"], 0, ["crypto", "equity"]),
    });
    const result = await getServerMarketStatusForUser();
    expect(result.copy).not.toBeNull();
    expect(result.copy).toContain("·");
  });

  it("a watchlist-only user (no holdings) gets the dual-venue line, never a guessed crypto-only claim", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseWith([], 3, []),
    });
    const result = await getServerMarketStatusForUser();
    expect(result.copy).not.toBeNull();
    expect(result.copy).toContain("·");
  });

  it("a data-read failure degrades to omitted copy, never throws", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: {
        from: () => {
          throw new Error("db exploded");
        },
      } as never,
    });
    const result = await getServerMarketStatusForUser();
    expect(result.copy).toBeNull();
    expect(result.sessions.length).toBeGreaterThan(0);
  });
});
