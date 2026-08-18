import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));
vi.mock("@/features/personal-intelligence/service", () => ({
  getServerPersonalSummaryInput: vi.fn(),
}));
vi.mock("@/features/decision-tracking/actions", () => ({
  getDashboardDecisionDataAction: vi.fn(),
}));

import { resolveSession } from "@/lib/session";
import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import { getDashboardDecisionDataAction } from "@/features/decision-tracking/actions";
import {
  clearCandidateTrackingOnPositionOpened,
  getRadarTrackingData,
} from "@/features/radar-tracking/service";
import { buildHolding } from "@/lib/mock-portfolio-data";

const mockedResolveSession = vi.mocked(resolveSession);
const mockedGetPersonalSummaryInput = vi.mocked(getServerPersonalSummaryInput);
const mockedGetDashboardDecisionData = vi.mocked(getDashboardDecisionDataAction);

const USER = { id: "user-1", email: "u@example.com" } as never;

beforeEach(() => {
  mockedResolveSession.mockReset();
  mockedGetPersonalSummaryInput.mockReset();
  mockedGetDashboardDecisionData.mockReset();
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
