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
import { completeOnboarding } from "@/features/onboarding/actions";

const mockedResolveSession = vi.mocked(resolveSession);
const mockedTrigger = vi.mocked(triggerUserContextBootstrap);

const USER = { id: "user-1", email: "u@example.com" } as never;

function supabaseReturning(error: { message: string } | null) {
  const builder = {
    update: () => builder,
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

describe("completeOnboarding", () => {
  it("schedules an initial bootstrap evaluation once onboarding genuinely completes", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseReturning(null) as never,
    });

    const result = await completeOnboarding();

    expect(result).toEqual({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({
      userId: "user-1",
      reasonCode: "onboarding-complete",
    });
  });

  it("a failed write never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabaseReturning({ message: "update failed" }) as never,
    });

    const result = await completeOnboarding();

    expect(result).toEqual({ error: "update failed" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });

  it("preview mode never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });
    await completeOnboarding();
    expect(mockedTrigger).not.toHaveBeenCalled();
  });
});
