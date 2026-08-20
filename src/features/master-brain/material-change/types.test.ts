import { describe, expect, it } from "vitest";
import { evaluateMaterialChange } from "@/features/master-brain/material-change/types";

type Toy = { score: number };
const isEqual = (a: Toy, b: Toy) => a.score === b.score;
const isMaterial = (a: Toy, b: Toy) => Math.abs(a.score - b.score) >= 10;

describe("evaluateMaterialChange", () => {
  it("the first evaluation of an entity is never a 'change'", () => {
    const result = evaluateMaterialChange({
      previous: null,
      next: { score: 50 },
      isEqual,
      isMaterial,
      reasonCodesIfMaterial: ["x"],
    });
    expect(result.changed).toBe(false);
    expect(result.material).toBe(false);
    expect(result.reasonCodes).toEqual(["initial-state"]);
  });

  it("an identical re-evaluation is not a change and not material", () => {
    const result = evaluateMaterialChange({
      previous: { score: 50 },
      next: { score: 50 },
      isEqual,
      isMaterial,
      reasonCodesIfMaterial: ["x"],
    });
    expect(result.changed).toBe(false);
    expect(result.material).toBe(false);
  });

  it("a small below-threshold move is a change but NOT material — no user-visible event merely because an internal score wobbled", () => {
    const result = evaluateMaterialChange({
      previous: { score: 50 },
      next: { score: 55 },
      isEqual,
      isMaterial,
      reasonCodesIfMaterial: ["material-move"],
    });
    expect(result.changed).toBe(true);
    expect(result.material).toBe(false);
    expect(result.reasonCodes).toEqual([]);
  });

  it("a move at/above the materiality threshold is material, with reason codes", () => {
    const result = evaluateMaterialChange({
      previous: { score: 50 },
      next: { score: 65 },
      isEqual,
      isMaterial,
      reasonCodesIfMaterial: ["material-move"],
    });
    expect(result.changed).toBe(true);
    expect(result.material).toBe(true);
    expect(result.reasonCodes).toEqual(["material-move"]);
  });
});
