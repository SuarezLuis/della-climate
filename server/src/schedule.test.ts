import { describe, expect, it } from "vitest";
import { dueEntries, type ScheduleEntry } from "./schedule";

const wake: ScheduleEntry = { time: "06:30", days: [1, 2, 3, 4, 5], target: 72, power: "on" };
const weekend: ScheduleEntry = { time: "06:30", days: [0, 6], target: null, power: "off" };

describe("dueEntries", () => {
  // Monday 2026-12-07 06:30 in New York is 11:30 UTC
  const mondayWake = Date.UTC(2026, 11, 7, 11, 30);

  it("fires an entry at its local time on its days only", () => {
    expect(dueEntries([wake, weekend], "America/New_York", mondayWake - 60_000, mondayWake)).toEqual([wake]);
    expect(dueEntries([wake, weekend], "UTC", mondayWake - 60_000, mondayWake)).toEqual([]);
  });

  it("fires once: the window is (from, to]", () => {
    expect(dueEntries([wake], "America/New_York", mondayWake, mondayWake + 60_000)).toEqual([]);
  });

  it("catches up on entries missed between checks", () => {
    expect(dueEntries([wake], "America/New_York", mondayWake - 5 * 60_000, mondayWake + 60_000)).toEqual([wake]);
  });
});
