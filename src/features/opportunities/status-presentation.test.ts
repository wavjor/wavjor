import { describe, expect, it } from "vitest";
import { resolveOpportunitiesStatusBanner } from "@/features/opportunities/status-presentation";
import type { MarketVenueSession } from "@/features/always-on-status/types";

const OPEN_SESSIONS: MarketVenueSession[] = [
  { venue: "US_EQUITIES", isOpen: true, label: "US markets open" },
  { venue: "CRYPTO", isOpen: true, label: "Crypto trading" },
];

const CLOSED_SESSIONS: MarketVenueSession[] = [
  { venue: "US_EQUITIES", isOpen: false, label: "US markets closed" },
  { venue: "CRYPTO", isOpen: true, label: "Crypto trading" },
];

describe("resolveOpportunitiesStatusBanner", () => {
  it("returns null (the calm default) when the system is active, data isn't stale, and the market is open", () => {
    const banner = resolveOpportunitiesStatusBanner({
      isStale: false,
      activityState: "ACTIVE",
      sessions: OPEN_SESSIONS,
      marketStatusCopy: "US markets open · Crypto trading",
    });
    expect(banner).toBeNull();
  });

  it("shows a calm, informational MARKET_CLOSED note when the US equity market is closed and nothing else is wrong -- never an error state", () => {
    const banner = resolveOpportunitiesStatusBanner({
      isStale: false,
      activityState: "ACTIVE",
      sessions: CLOSED_SESSIONS,
      marketStatusCopy: "US markets closed · Crypto trading",
    });
    expect(banner).toEqual({
      kind: "MARKET_CLOSED",
      label: "US markets closed · Crypto trading",
      note: "Equity price-driven opportunities may be quieter until the next session. Wavjor is still monitoring news, portfolio context, and 24/7 markets.",
    });
  });

  it("falls back to the plain per-venue label when no tailored market-status copy exists yet (e.g. a brand-new user)", () => {
    const banner = resolveOpportunitiesStatusBanner({
      isStale: false,
      activityState: "ACTIVE",
      sessions: CLOSED_SESSIONS,
      marketStatusCopy: null,
    });
    expect(banner).toMatchObject({ kind: "MARKET_CLOSED", label: "US markets closed" });
  });

  it("STALE takes priority over a closed market -- a genuine problem is never explained away by closure", () => {
    const banner = resolveOpportunitiesStatusBanner({
      isStale: true,
      activityState: "ACTIVE",
      sessions: CLOSED_SESSIONS,
      marketStatusCopy: "US markets closed · Crypto trading",
    });
    expect(banner).toEqual({ kind: "STALE", label: "Stale — no new activity detected recently" });
  });

  it("SYSTEM_DELAYED takes priority over everything else -- a real operational problem must never masquerade as normal market closure", () => {
    const banner = resolveOpportunitiesStatusBanner({
      isStale: false,
      activityState: "STALE",
      sessions: CLOSED_SESSIONS,
      marketStatusCopy: "US markets closed · Crypto trading",
    });
    expect(banner).toEqual({ kind: "SYSTEM_DELAYED", label: "Wavjor's background check is delayed" });
  });

  it("SYSTEM_DELAYED fires for UNAVAILABLE too, with its own distinct honest label", () => {
    const banner = resolveOpportunitiesStatusBanner({
      isStale: false,
      activityState: "UNAVAILABLE",
      sessions: OPEN_SESSIONS,
      marketStatusCopy: null,
    });
    expect(banner).toEqual({
      kind: "SYSTEM_DELAYED",
      label: "Wavjor's background check is unavailable",
    });
  });

  it("a merely DELAYED (not yet STALE) activity state does not itself trigger the system banner -- only genuinely degraded states do", () => {
    const banner = resolveOpportunitiesStatusBanner({
      isStale: false,
      activityState: "DELAYED",
      sessions: OPEN_SESSIONS,
      marketStatusCopy: null,
    });
    expect(banner).toBeNull();
  });

  it("returns null when the market is open and nothing else needs surfacing, regardless of copy", () => {
    const banner = resolveOpportunitiesStatusBanner({
      isStale: false,
      activityState: "ACTIVE",
      sessions: OPEN_SESSIONS,
      marketStatusCopy: "US markets open · Crypto trading",
    });
    expect(banner).toBeNull();
  });
});
