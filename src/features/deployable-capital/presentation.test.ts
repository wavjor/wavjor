import { describe, expect, it } from "vitest";
import { buildDeployableCapitalDashboardDisplay } from "@/features/deployable-capital/presentation";
import { buildDeployableCapitalContext } from "@/features/deployable-capital/builder";
import { buildRawDeployableCapitalInput } from "@/features/deployable-capital/test-fixtures";

const NOW = "2026-08-14T12:00:00.000Z";

describe("buildDeployableCapitalDashboardDisplay", () => {
  it("null context (never loaded) -> NOT_SET, never $0", () => {
    const display = buildDeployableCapitalDashboardDisplay(null);
    expect(display.status).toBe("NOT_SET");
    expect(display.amount).toBeNull();
  });

  it("UNKNOWN status -> NOT_SET", () => {
    const context = buildDeployableCapitalContext(buildRawDeployableCapitalInput(), NOW);
    const display = buildDeployableCapitalDashboardDisplay(context);
    expect(display.status).toBe("NOT_SET");
  });

  it("a real known amount -> SET with the real figure, no caption", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 5000, updatedAt: NOW }),
      NOW,
    );
    const display = buildDeployableCapitalDashboardDisplay(context);
    expect(display.status).toBe("SET");
    expect(display.amount).toBe(5000);
    expect(display.caption).toBeNull();
  });

  it("a real known zero -> SET with amount 0, distinct from NOT_SET", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 0, updatedAt: NOW }),
      NOW,
    );
    const display = buildDeployableCapitalDashboardDisplay(context);
    expect(display.status).toBe("SET");
    expect(display.amount).toBe(0);
  });

  it("a stale figure -> SET with a caution caption, amount still shown (never zeroed)", () => {
    const context = buildDeployableCapitalContext(
      buildRawDeployableCapitalInput({ amount: 4200, updatedAt: "2026-01-01T00:00:00.000Z" }),
      NOW,
    );
    const display = buildDeployableCapitalDashboardDisplay(context);
    expect(display.status).toBe("SET");
    expect(display.amount).toBe(4200);
    expect(display.caption).not.toBeNull();
  });
});
