import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));
vi.mock("@/features/personal-intelligence/service", () => ({
  getServerPersonalSummaryInput: vi.fn(),
}));
vi.mock("@/features/decision-tracking/actions", () => ({
  getDashboardDecisionDataAction: vi.fn(),
}));
vi.mock("@/features/decision-tracking/persistence", () => ({
  getDecisionTrackingRepository: vi.fn(),
}));

import { resolveSession } from "@/lib/session";
import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import { getDashboardDecisionDataAction } from "@/features/decision-tracking/actions";
import { getDecisionTrackingRepository } from "@/features/decision-tracking/persistence";
import {
  clearCandidateTrackingOnPositionOpened,
  getRadarDetailState,
  getRadarTrackingData,
} from "@/features/radar-tracking/service";
import { buildHolding } from "@/lib/mock-portfolio-data";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";

const mockedResolveSession = vi.mocked(resolveSession);
const mockedGetPersonalSummaryInput = vi.mocked(getServerPersonalSummaryInput);
const mockedGetDashboardDecisionData = vi.mocked(getDashboardDecisionDataAction);
const mockedGetRepository = vi.mocked(getDecisionTrackingRepository);

const USER = { id: "user-1", email: "u@example.com" } as never;

beforeEach(() => {
  mockedResolveSession.mockReset();
  mockedGetPersonalSummaryInput.mockReset();
  mockedGetDashboardDecisionData.mockReset();
  mockedGetRepository.mockReset();
});

describe("clearCandidateTrackingOnPositionOpened", () => {
  it("deletes the watchlist_items row for that user+symbol", async () => {
    const eq2 = vi.fn().mockResolvedValue({ error: null });
    const eq1 = vi.fn(() => ({ eq: eq2 }));
    const deleteFn = vi.fn(() => ({ eq: eq1 }));
    const from = vi.fn(() => ({ delete: deleteFn }));
    const supabase = { from } as never;

    await clearCandidateTrackingOnPositionOpened(supabase, "user-1", "AAPL");

    expect(from).toHaveBeenCalledWith("watchlist_items");
    expect(deleteFn).toHaveBeenCalled();
    expect(eq1).toHaveBeenCalledWith("user_id", "user-1");
    expect(eq2).toHaveBeenCalledWith("symbol", "AAPL");
  });
});

describe("getRadarTrackingData", () => {
  it("session-less/dev-preview requests degrade to the honest empty shape, never fabricated lists", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });

    const result = await getRadarTrackingData();

    expect(result).toEqual({ owned: [], opportunities: [], candidates: [] });
    expect(mockedGetPersonalSummaryInput).not.toHaveBeenCalled();
  });

  it("a null personal summary input (no portfolio yet) degrades to the empty shape", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: {} as never });
    mockedGetPersonalSummaryInput.mockResolvedValue(null);
    mockedGetDashboardDecisionData.mockResolvedValue({ snapshots: [], recentTransitions: [] });

    const result = await getRadarTrackingData();

    expect(result).toEqual({ owned: [], opportunities: [], candidates: [] });
  });

  it("composes owned/opportunity/candidate lists from real holdings + watchlist + decision data", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: {} as never });
    mockedGetPersonalSummaryInput.mockResolvedValue({
      holdings: [
        buildHolding({
          symbol: "AAPL",
          name: "Apple Inc.",
          shares: 10,
          avgPrice: 150,
          currentPrice: 180,
          currency: "USD",
          assetType: "equity",
        }),
      ],
      cashBalance: 5000,
      exchangeRates: {},
      watchlistSymbols: ["META", "AAPL"],
    });
    mockedGetDashboardDecisionData.mockResolvedValue({ snapshots: [], recentTransitions: [] });

    const result = await getRadarTrackingData();

    expect(result.owned).toHaveLength(1);
    expect(result.owned[0].symbol).toBe("AAPL");
    // AAPL is owned, so even though it's still in watchlistSymbols it must
    // never double-count as a candidate too.
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].symbol).toBe("META");
    expect(result.opportunities).toHaveLength(0);
  });
});

describe("getRadarDetailState", () => {
  it("session-less/dev-preview requests return null", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });

    const result = await getRadarDetailState("AAPL");

    expect(result).toBeNull();
  });

  it("resolves OWNED without ever querying the fallback snapshot repository", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: {} as never });
    mockedGetPersonalSummaryInput.mockResolvedValue({
      holdings: [
        buildHolding({
          symbol: "AAPL",
          name: "Apple Inc.",
          shares: 10,
          avgPrice: 150,
          currentPrice: 180,
          currency: "USD",
          assetType: "equity",
        }),
      ],
      cashBalance: 5000,
      exchangeRates: {},
      watchlistSymbols: [],
    });
    mockedGetDashboardDecisionData.mockResolvedValue({ snapshots: [], recentTransitions: [] });

    const result = await getRadarDetailState("AAPL");

    expect(result?.kind).toBe("OWNED");
    expect(mockedGetRepository).not.toHaveBeenCalled();
  });

  it("an untracked symbol with a real decision snapshot resolves to UNTRACKED_EVALUATED", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: {} as never });
    mockedGetPersonalSummaryInput.mockResolvedValue({
      holdings: [],
      cashBalance: 0,
      exchangeRates: {},
      watchlistSymbols: [],
    });
    mockedGetDashboardDecisionData.mockResolvedValue({ snapshots: [], recentTransitions: [] });
    const snapshot = buildDecisionSnapshotFixture({ symbol: "MSFT", action: "WAIT" });
    mockedGetRepository.mockResolvedValue({
      listLatestSnapshots: vi.fn().mockResolvedValue(new Map([["MSFT", snapshot]])),
    } as never);

    const result = await getRadarDetailState("MSFT");

    expect(result).toEqual({
      kind: "UNTRACKED_EVALUATED",
      symbol: "MSFT",
      presentation: expect.objectContaining({ action: "WAIT" }),
    });
  });

  it("a repository failure degrades to UNTRACKED_UNEVALUATED rather than throwing", async () => {
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: {} as never });
    mockedGetPersonalSummaryInput.mockResolvedValue({
      holdings: [],
      cashBalance: 0,
      exchangeRates: {},
      watchlistSymbols: [],
    });
    mockedGetDashboardDecisionData.mockResolvedValue({ snapshots: [], recentTransitions: [] });
    mockedGetRepository.mockRejectedValue(new Error("db unavailable"));

    const result = await getRadarDetailState("ZZZZ");

    expect(result).toEqual({ kind: "UNTRACKED_UNEVALUATED", symbol: "ZZZZ" });
  });
});
