import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/background-orchestration/service", () => ({
  triggerUserContextBootstrap: vi.fn(),
}));
vi.mock("@/features/signal-engine/service", () => ({
  runSignalEngine: vi.fn(() => {
    throw new Error("Signal Engine must never run synchronously from a mutation action");
  }),
}));
vi.mock("@/features/radar-engine/service", () => ({
  runRadarEngine: vi.fn(() => {
    throw new Error("Radar Engine must never run synchronously from a mutation action");
  }),
}));

import { resolveSession } from "@/lib/session";
import { triggerUserContextBootstrap } from "@/features/background-orchestration/service";
import { addWatchlistSymbol, removeWatchlistSymbol } from "@/features/watchlist/actions";

const mockedResolveSession = vi.mocked(resolveSession);
const mockedTrigger = vi.mocked(triggerUserContextBootstrap);

const USER = { id: "user-1", email: "u@example.com" } as never;

function supabaseReturning(error: { message: string } | null) {
  const builder = {
    upsert: () => builder,
    delete: () => builder,
    eq: () => builder,
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: null, error }).then(resolve),
  };
  return { from: () => builder };
}

beforeEach(() => {
  mockedTrigger.mockReset();
  mockedResolveSession.mockReset();
});

describe("addWatchlistSymbol", () => {
  it("schedules bootstrap after a successful add", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseReturning(null) as never,
    });

    const result = await addWatchlistSymbol({ symbol: "NVDA" });

    expect(result).toEqual({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "watchlist-added" });
  });

  it("a failed write never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseReturning({ message: "insert failed" }) as never,
    });

    const result = await addWatchlistSymbol({ symbol: "NVDA" });

    expect(result).toEqual({ error: "insert failed" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });

  it("preview mode never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });
    await addWatchlistSymbol({ symbol: "NVDA" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });
});

describe("removeWatchlistSymbol", () => {
  it("still schedules bootstrap when this was the user's last watchlist symbol", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseReturning(null) as never,
    });

    const result = await removeWatchlistSymbol({ symbol: "NVDA" });

    expect(result).toEqual({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({
      userId: "user-1",
      reasonCode: "watchlist-removed",
    });
  });

  it("a failed delete never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseReturning({ message: "delete failed" }) as never,
    });

    const result = await removeWatchlistSymbol({ symbol: "NVDA" });

    expect(result).toEqual({ error: "delete failed" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });
});
