import { describe, expect, it } from "vitest";
import { isHysteresisBlocked, materialityOf } from "@/features/evidence-engine/materiality";

describe("materialityOf", () => {
  it("classifies a small movement as MINOR", () => {
    expect(materialityOf(2)).toBe("MINOR");
    expect(materialityOf(-2)).toBe("MINOR");
  });

  it("classifies a real movement as MEANINGFUL", () => {
    expect(materialityOf(14)).toBe("MEANINGFUL");
    expect(materialityOf(-14)).toBe("MEANINGFUL");
  });

  it("classifies a large movement as MAJOR", () => {
    expect(materialityOf(25)).toBe("MAJOR");
    expect(materialityOf(-20)).toBe("MAJOR");
  });

  it("uses magnitude, not sign", () => {
    expect(materialityOf(14)).toBe(materialityOf(-14));
  });
});

describe("isHysteresisBlocked", () => {
  it("blocks a MINOR delta from producing a state transition", () => {
    expect(isHysteresisBlocked(2)).toBe(true);
  });

  it("never blocks a MEANINGFUL or MAJOR delta", () => {
    expect(isHysteresisBlocked(14)).toBe(false);
    expect(isHysteresisBlocked(25)).toBe(false);
  });
});
