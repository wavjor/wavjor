import { describe, expect, it } from "vitest";
import { classifySmartAlertEligibility } from "@/features/smart-alerts/eligibility";

describe("classifySmartAlertEligibility", () => {
  it("CRITICAL is always URGENT_NOTIFICATION-eligible", () => {
    const result = classifySmartAlertEligibility({ severity: "CRITICAL", owned: false, isStrongOpportunity: false });
    expect(result.notificationEligible).toBe(true);
    expect(result.dashboardEligible).toBe(true);
    expect(result.deliveryLevel).toBe("URGENT_NOTIFICATION");
  });

  it("HIGH is always NOTIFICATION-eligible", () => {
    const result = classifySmartAlertEligibility({ severity: "HIGH", owned: false, isStrongOpportunity: false });
    expect(result.notificationEligible).toBe(true);
    expect(result.deliveryLevel).toBe("NOTIFICATION");
  });

  it("MEDIUM + owned is notification-eligible", () => {
    const result = classifySmartAlertEligibility({ severity: "MEDIUM", owned: true, isStrongOpportunity: false });
    expect(result.notificationEligible).toBe(true);
    expect(result.requiresAttention).toBe(true);
  });

  it("MEDIUM + unowned + strong opportunity is notification-eligible", () => {
    const result = classifySmartAlertEligibility({ severity: "MEDIUM", owned: false, isStrongOpportunity: true });
    expect(result.notificationEligible).toBe(true);
  });

  it("MEDIUM + unowned + not a strong opportunity is activity-only", () => {
    const result = classifySmartAlertEligibility({ severity: "MEDIUM", owned: false, isStrongOpportunity: false });
    expect(result.notificationEligible).toBe(false);
    expect(result.dashboardEligible).toBe(false);
    expect(result.deliveryLevel).toBe("ACTIVITY_ONLY");
  });

  it("LOW is never notification-eligible and never dashboard-eligible, by default", () => {
    const result = classifySmartAlertEligibility({ severity: "LOW", owned: true, isStrongOpportunity: false });
    expect(result.notificationEligible).toBe(false);
    expect(result.dashboardEligible).toBe(false);
    expect(result.requiresAttention).toBe(false);
    expect(result.deliveryLevel).toBe("ACTIVITY_ONLY");
  });
});
