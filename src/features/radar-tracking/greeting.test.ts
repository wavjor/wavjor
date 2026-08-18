import { describe, expect, it } from "vitest";
import { buildGreeting } from "@/features/radar-tracking/greeting";

describe("buildGreeting", () => {
  it("says good morning between 5 and 11", () => {
    expect(buildGreeting(5)).toBe("Good morning");
    expect(buildGreeting(11)).toBe("Good morning");
  });

  it("says good afternoon between 12 and 17", () => {
    expect(buildGreeting(12)).toBe("Good afternoon");
    expect(buildGreeting(17)).toBe("Good afternoon");
  });

  it("says good evening between 18 and 4", () => {
    expect(buildGreeting(18)).toBe("Good evening");
    expect(buildGreeting(23)).toBe("Good evening");
    expect(buildGreeting(0)).toBe("Good evening");
    expect(buildGreeting(4)).toBe("Good evening");
  });
});
