import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `actions.ts` resolves its own session and talks to Supabase directly (no
 * intermediate service layer) — mocked here at the session boundary with a
 * small fluent Supabase stub, and at `triggerUserContextBootstrap` so these
 * tests verify ONLY the mutation → bootstrap-hook wiring, never the real
 * background pipeline (already covered by `background-orchestration`'s own
 * tests) and never a real Signal/Radar/Fusion call.
 */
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
import {
  createPortfolio,
  removePosition,
  savePosition,
  sellHolding,
} from "@/features/portfolio/actions";

const mockedResolveSession = vi.mocked(resolveSession);
const mockedTrigger = vi.mocked(triggerUserContextBootstrap);

const USER = { id: "user-1", email: "u@example.com" } as never;

type ChainResult = { data: unknown; error: unknown };

/** A minimal fluent Supabase stub: every chain method returns itself; awaiting it resolves the NEXT queued response, in call order — matches each action's own known, fixed query sequence (verified by reading the production code). */
function createSequentialSupabaseMock(responses: ChainResult[]) {
  let index = 0;
  const from = vi.fn(() => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      order: () => builder,
      limit: () => builder,
      insert: () => builder,
      update: () => builder,
      upsert: () => builder,
      delete: () => builder,
      maybeSingle: () => builder,
      single: () => builder,
      then: (resolve: (value: ChainResult) => unknown, reject: (reason: unknown) => unknown) => {
        const result = responses[index] ?? { data: null, error: null };
        index += 1;
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return builder;
  });
  return { from };
}

beforeEach(() => {
  mockedTrigger.mockReset();
  mockedResolveSession.mockReset();
});

describe("savePosition", () => {
  it("a failed write never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-1" }, error: null }, // ownership check
        { data: null, error: null }, // no existing holding (mode: buy)
        { data: null, error: { message: "db write failed" } }, // upsert fails
      ]) as never,
    });

    const result = await savePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      purchasePrice: 150,
      currentPrice: 180,
      currency: "USD",
      mode: "buy",
    });

    expect(result).toEqual({ error: "db write failed" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });

  it("a successful holding add schedules bootstrap after the write succeeds", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-1" }, error: null },
        { data: null, error: null },
        { data: null, error: null },
      ]) as never,
    });

    const result = await savePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      purchasePrice: 150,
      currentPrice: 180,
      currency: "USD",
      mode: "buy",
    });

    expect(result).toMatchObject({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "holding-saved" });
  });
});

describe("createPortfolio", () => {
  it("schedules bootstrap on a successfully created portfolio", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-2", name: "Growth", description: null }, error: null },
      ]) as never,
    });

    const result = await createPortfolio({ name: "Growth" });

    expect(result).toMatchObject({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({
      userId: "user-1",
      reasonCode: "portfolio-created",
    });
  });

  it("a failed insert never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: null, error: { message: "insert failed" } },
      ]) as never,
    });

    const result = await createPortfolio({ name: "Growth" });

    expect(result).toEqual({ error: "insert failed" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });
});

describe("removePosition", () => {
  it("still schedules bootstrap when removing the last holding leaves the portfolio empty", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-1" }, error: null },
        { data: null, error: null },
      ]) as never,
    });

    const result = await removePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
    });

    expect(result).toEqual({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "holding-removed" });
  });
});

describe("sellHolding", () => {
  it("schedules bootstrap on a full sell", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-1" }, error: null },
        { data: { quantity: 10 }, error: null },
        { data: null, error: null },
      ]) as never,
    });

    const result = await sellHolding({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      quantity: 10,
    });

    expect(result).toEqual({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "holding-sold" });
  });
});

describe("preview mode", () => {
  it("never schedules bootstrap — dev-preview has no real user to schedule for", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });

    await savePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      purchasePrice: 150,
      currentPrice: 180,
      currency: "USD",
      mode: "buy",
    });

    expect(mockedTrigger).not.toHaveBeenCalled();
  });
});
