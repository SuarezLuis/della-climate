import { describe, expect, it } from "vitest";
import { interpolate } from "./outdoor";

describe("interpolate", () => {
  const points = [
    { time: 0, value: 10 },
    { time: 3600_000, value: 12 },
    { time: 7200_000, value: 11 },
  ];
  it("reads between hourly points and on them", () => {
    expect(interpolate(points, 1800_000)).toBe(11);
    expect(interpolate(points, 3600_000)).toBe(12);
    expect(interpolate(points, 5400_000)).toBe(11.5);
  });
  it("has nothing outside the hours it was given", () => {
    expect(interpolate(points, -1)).toBeNull();
    expect(interpolate(points, 7200_001)).toBeNull();
  });
});
