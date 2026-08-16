import { describe, expect, it } from "vitest";
import { applyAlertPreferenceFilter, isActivityOnlyVisible, pickRealAlertPreferences } from "@/features/smart-alerts/preferences";
import { buildTransitionFixture, FIXTURE_NOW } from "@/features/smart-alerts/test-fixtures";
import { buildSmartAlertFromTransition } from "@/features/smart-alerts/builder";
import type { SmartAlert } from "@/features/smart-alerts/types";

function alertWith(overrides: Partial<SmartAlert>): SmartAlert {
  const transition = buildTransitionFixture();
  const built = buildSmartAlertFromTransition({
    transition,
    owned: true,
    positionWeightPercent: 10,
    currentConfidenceScore: 50,
    decisionReady: true,
    now: FIXTURE_NOW,
  });
  if (!built) throw new Error("test: fixture didn't produce an alert");
  return { ...built, ...overrides };
}

describe("applyAlertPreferenceFilter", () => {
  it("null/undefined preferences pass every alert through unchanged (opt-out model)", () => {
    const alert = alertWith({ severity: "MEDIUM", category: "POSITION_RISK", deliveryLevel: "NOTIFICATION", notificationEligible: true });
    expect(applyAlertPreferenceFilter([alert], null)).toEqual([alert]);
    expect(applyAlertPreferenceFilter([alert], undefined)).toEqual([alert]);
  });

  it("CRITICAL_ONLY downgrades a non-critical alert to ACTIVITY_ONLY", () => {
    const alert = alertWith({ severity: "HIGH", category: "POSITION_RISK", deliveryLevel: "NOTIFICATION", notificationEligible: true });
    const [result] = applyAlertPreferenceFilter([alert], { CRITICAL_ONLY: true });
    expect(result.deliveryLevel).toBe("ACTIVITY_ONLY");
    expect(result.notificationEligible).toBe(false);
  });

  it("CRITICAL_ONLY never downgrades a genuinely CRITICAL alert", () => {
    const alert = alertWith({ severity: "CRITICAL", category: "POSITION_RISK", deliveryLevel: "URGENT_NOTIFICATION", notificationEligible: true });
    const [result] = applyAlertPreferenceFilter([alert], { CRITICAL_ONLY: true });
    expect(result.deliveryLevel).toBe("URGENT_NOTIFICATION");
  });

  it("POSITION_CHANGES: false downgrades POSITION_RISK but leaves NEW_OPPORTUNITY untouched", () => {
    const positionAlert = alertWith({ severity: "HIGH", category: "POSITION_RISK", deliveryLevel: "NOTIFICATION", notificationEligible: true });
    const opportunityAlert = alertWith({ severity: "MEDIUM", category: "NEW_OPPORTUNITY", deliveryLevel: "NOTIFICATION", notificationEligible: true });
    const [a, b] = applyAlertPreferenceFilter([positionAlert, opportunityAlert], { POSITION_CHANGES: false });
    expect(a.deliveryLevel).toBe("ACTIVITY_ONLY");
    expect(b.deliveryLevel).toBe("NOTIFICATION");
  });

  it("OPPORTUNITY_CHANGES: false downgrades NEW_OPPORTUNITY/OPPORTUNITY_WEAKENED only", () => {
    const alert = alertWith({ severity: "MEDIUM", category: "OPPORTUNITY_WEAKENED", deliveryLevel: "NOTIFICATION", notificationEligible: true });
    const [result] = applyAlertPreferenceFilter([alert], { OPPORTUNITY_CHANGES: false });
    expect(result.deliveryLevel).toBe("ACTIVITY_ONLY");
  });

  it("THESIS_CHANGES: false downgrades THESIS_WARNING only", () => {
    const alert = alertWith({ severity: "LOW", category: "THESIS_WARNING", deliveryLevel: "ACTIVITY_ONLY", notificationEligible: false });
    const [result] = applyAlertPreferenceFilter([alert], { THESIS_CHANGES: false });
    expect(result.deliveryLevel).toBe("ACTIVITY_ONLY"); // already activity-only, stays that way
  });

  it("an explicit true preference never upgrades an alert beyond what the delivery policy already decided", () => {
    const alert = alertWith({ severity: "LOW", category: "POSITION_RISK", deliveryLevel: "ACTIVITY_ONLY", notificationEligible: false });
    const [result] = applyAlertPreferenceFilter([alert], { POSITION_CHANGES: true });
    expect(result.deliveryLevel).toBe("ACTIVITY_ONLY"); // unchanged — preferences only ever downgrade
  });
});

describe("pickRealAlertPreferences", () => {
  // Regression coverage for the real dead-toggle bug this audit found: the
  // Settings UI used to write `price`/`ai-signal`/`risk`/`news` into this
  // same JSON column, none of which this domain's filter ever reads —
  // every Settings toggle was a silent no-op. This allowlist is what makes
  // that impossible to reintroduce silently.
  it("keeps only the real Smart Alerts V3 keys, dropping unrelated/legacy ones", () => {
    const raw = { price: true, "ai-signal": true, risk: true, news: false, CRITICAL_ONLY: true };
    expect(pickRealAlertPreferences(raw)).toEqual({ CRITICAL_ONLY: true });
  });

  it("returns an empty object for null/undefined input", () => {
    expect(pickRealAlertPreferences(null)).toEqual({});
    expect(pickRealAlertPreferences(undefined)).toEqual({});
  });

  it("ignores a non-boolean value at a real key rather than coercing it", () => {
    const raw = { POSITION_CHANGES: "false" as unknown as boolean };
    expect(pickRealAlertPreferences(raw)).toEqual({});
  });

  it("round-trips every real key when all are present and boolean", () => {
    const raw = {
      CRITICAL_ONLY: true,
      POSITION_CHANGES: false,
      OPPORTUNITY_CHANGES: true,
      THESIS_CHANGES: false,
      ACTIVITY_ONLY_VISIBLE: true,
    };
    expect(pickRealAlertPreferences(raw)).toEqual(raw);
  });
});

describe("isActivityOnlyVisible", () => {
  it("defaults to visible when unset", () => {
    expect(isActivityOnlyVisible(null)).toBe(true);
    expect(isActivityOnlyVisible({})).toBe(true);
  });

  it("respects an explicit opt-out", () => {
    expect(isActivityOnlyVisible({ ACTIVITY_ONLY_VISIBLE: false })).toBe(false);
  });
});
