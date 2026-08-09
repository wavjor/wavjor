import { describe, expect, it } from "vitest";
import { assessRadar } from "@/features/radar-engine/assessment";
import { computeRadarRouting } from "@/features/radar-engine/routing";
import { buildRadarEventSituation, buildRadarInput } from "@/features/radar-engine/test-fixtures";

describe("radar routing eligibility", () => {
  it("NORMAL routes to Dashboard only", () => {
    const routing = computeRadarRouting({
      severityBand: "NORMAL",
      timeSensitivity: "ROUTINE",
      freshness: "FRESH",
      provenance: "LIVE",
      isSimulated: false,
    });
    expect(routing.dashboardEligible).toBe(true);
    expect(routing.notificationCenterEligible).toBe(false);
    expect(routing.pushEligible).toBe(false);
  });

  it("IMPORTANT is Notification Center eligible but never push", () => {
    const routing = computeRadarRouting({
      severityBand: "IMPORTANT",
      timeSensitivity: "IMMEDIATE",
      freshness: "FRESH",
      provenance: "LIVE",
      isSimulated: false,
    });
    expect(routing.notificationCenterEligible).toBe(true);
    expect(routing.pushEligible).toBe(false);
  });

  it("CRITICAL but not time-sensitive is NOT push eligible — high score alone is never enough", () => {
    const routing = computeRadarRouting({
      severityBand: "CRITICAL",
      timeSensitivity: "ELEVATED",
      freshness: "FRESH",
      provenance: "LIVE",
      isSimulated: false,
    });
    expect(routing.notificationCenterEligible).toBe(true);
    expect(routing.pushEligible).toBe(false);
    expect(routing.reasons).toContain("routing:push-requires-immediate-fresh-trusted");
  });

  it("CRITICAL + genuinely time-sensitive + fresh trusted evidence IS push eligible", () => {
    const routing = computeRadarRouting({
      severityBand: "CRITICAL",
      timeSensitivity: "IMMEDIATE",
      freshness: "FRESH",
      provenance: "LIVE",
      isSimulated: false,
    });
    expect(routing.pushEligible).toBe(true);
  });

  it("a stale critical situation is never push eligible (and not deliverable at all)", () => {
    const routing = computeRadarRouting({
      severityBand: "CRITICAL",
      timeSensitivity: "IMMEDIATE",
      freshness: "STALE",
      provenance: "LIVE",
      isSimulated: false,
    });
    expect(routing.pushEligible).toBe(false);
    expect(routing.notificationCenterEligible).toBe(false);
  });

  it("a simulated critical situation is never push or notification eligible", () => {
    const routing = computeRadarRouting({
      severityBand: "CRITICAL",
      timeSensitivity: "IMMEDIATE",
      freshness: "FRESH",
      provenance: "MOCK",
      isSimulated: true,
    });
    expect(routing.pushEligible).toBe(false);
    expect(routing.notificationCenterEligible).toBe(false);
    expect(routing.dashboardEligible).toBe(true); // visible, with trust state exposed
  });

  it("end-to-end: a fresh owned company event reaches CRITICAL + IMMEDIATE + push eligible", () => {
    const [situation] = assessRadar(
      buildRadarInput({
        situations: [buildRadarEventSituation()],
        holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      }),
    );
    expect(situation.severity.band).toBe("CRITICAL");
    expect(situation.timeSensitivity).toBe("IMMEDIATE");
    expect(situation.routing.pushEligible).toBe(true);
  });

  it("end-to-end: the same event with AGING freshness loses urgency and push eligibility", () => {
    const [situation] = assessRadar(
      buildRadarInput({
        situations: [buildRadarEventSituation({ observedAt: "2026-08-08T12:00:00.000Z" })],
        holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      }),
    );
    expect(situation.timeSensitivity).toBe("ROUTINE");
    expect(situation.routing.pushEligible).toBe(false);
  });
});
