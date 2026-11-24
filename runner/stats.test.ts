import { describe, expect, it } from "vitest";
import { wilsonInterval } from "./stats";

// Expected values: 5 of 10 and 0 of 10 are the usual textbook examples; all were computed separately
// from the Wilson score formula with z = 1.959964, outside this module.

describe("The 95% Wilson score interval of a pass rate", () => {
  it.each([
    [5, 10, 0.2366, 0.7634],
    [0, 10, 0, 0.2775],
    [10, 10, 0.7225, 1],
    [1, 1, 0.2065, 1],
    [30, 44, 0.5344, 0.8],
  ])("for %i passed of %i is %f to %f", (passed, played, low, high) => {
    const interval = wilsonInterval(passed, played);

    expect(interval?.low).toBeCloseTo(low, 4);
    expect(interval?.high).toBeCloseTo(high, 4);
  });

  it("is undefined when nothing was played", () => {
    expect(wilsonInterval(0, 0)).toBeNull();
  });

  it("refuses counts that cannot be", () => {
    expect(() => wilsonInterval(3, 2)).toThrow();
    expect(() => wilsonInterval(-1, 2)).toThrow();
  });
});
