import { describe, expect, it } from "vitest";
import { changeoverMode, nextMode, nextSetpoint, pickMode, setpointBounds, steering, type ControlInput, type ModeInput } from "./control";

const input = (overrides: Partial<ControlInput>): ControlInput => ({
  room: 74,
  target: 74,
  deadband: 0.5,
  base: 23,
  current: 23,
  maxOffset: 3,
  sinceChangeMs: 600_000,
  minIntervalMs: 600_000,
  ...overrides,
});

describe("nextSetpoint", () => {
  it("holds inside the deadband", () => {
    expect(nextSetpoint(input({ room: 74.4 }))).toBe(23);
    expect(nextSetpoint(input({ room: 73.6 }))).toBe(23);
  });

  it("lowers the setpoint one degree when the room is too warm", () => {
    expect(nextSetpoint(input({ room: 75 }))).toBe(22);
  });

  it("raises the setpoint one degree when the room is too cold", () => {
    expect(nextSetpoint(input({ room: 73 }))).toBe(24);
  });

  it("jumps by the gap when the room is far off", () => {
    expect(nextSetpoint(input({ room: 75.8, target: 80, base: 80, current: 81, maxOffset: 8, degree: 1 }))).toBe(85);
    expect(nextSetpoint(input({ room: 80, target: 74, base: 74, current: 74, maxOffset: 3, degree: 1 }))).toBe(71);
  });

  it("steps past the unit's own reading so the unit acts", () => {
    expect(nextSetpoint(input({ room: 76, target: 78, base: 78, current: 78, maxOffset: 10, degree: 1, reading: 84 }))).toBe(86);
    expect(nextSetpoint(input({ room: 80, target: 74, base: 74, current: 74, maxOffset: 10, degree: 1, reading: 70 }))).toBe(64);
    expect(nextSetpoint(input({ room: 73, reading: 20 }))).toBe(24);
  });

  it("turns around from the target once the room passes it", () => {
    expect(nextSetpoint(input({ room: 79, target: 78, base: 78, current: 88, maxOffset: 10, degree: 1, reading: 88 }))).toBe(77);
    expect(nextSetpoint(input({ room: 76, target: 78, base: 78, current: 70, maxOffset: 10, degree: 1, reading: 72 }))).toBe(80);
  });

  it("never moves past the allowed offset", () => {
    expect(nextSetpoint(input({ room: 80, current: 20 }))).toBe(20);
    expect(nextSetpoint(input({ room: 60, current: 26 }))).toBe(26);
  });

  it("pulls a setpoint changed elsewhere back inside the offset", () => {
    expect(nextSetpoint(input({ room: 74, current: 16 }))).toBe(20);
  });

  it("waits out the minimum interval between changes", () => {
    expect(nextSetpoint(input({ room: 80, sinceChangeMs: 300_000 }))).toBe(23);
  });

  it("falls back to the plain target without a room reading", () => {
    expect(nextSetpoint(input({ room: null, current: 20, sinceChangeMs: 0 }))).toBe(23);
  });
});

describe("steering", () => {
  const state = { enabled: true, power: true, room: 75, offset: 0, parked: null, manual: false };

  it("names what is being sent", () => {
    expect(steering({ ...state, offset: -2 })).toBe("cooler");
    expect(steering({ ...state, offset: 1 })).toBe("warmer");
    expect(steering(state)).toBe("holding");
  });

  it("says why nothing is being steered", () => {
    expect(steering({ ...state, enabled: false })).toBe("watching");
    expect(steering({ ...state, power: null, offset: null })).toBe("unreachable");
    expect(steering({ ...state, power: false })).toBe("off");
    expect(steering({ ...state, room: null })).toBe("no-sensor");
  });

  it("says when someone else took control", () => {
    expect(steering({ ...state, manual: true })).toBe("manual");
  });

  it("says when the unit is parked on fan only", () => {
    expect(steering({ ...state, parked: "cold" })).toBe("fan");
  });
});

describe("nextMode", () => {
  const mode = (overrides: Partial<ModeInput>): ModeInput => ({
    fallback: true,
    room: 72,
    target: 74,
    deadband: 0.5,
    mode: "cold",
    parked: null,
    atLimit: true,
    sinceChangeMs: 3_600_000,
    minIntervalMs: 600_000,
    ...overrides,
  });

  it("parks on fan only once the setpoint can't go further and the room is past the target", () => {
    expect(nextMode(mode({}))).toBe("wind");
    expect(nextMode(mode({ mode: "hot", room: 76 }))).toBe("wind");
  });

  it("keeps nudging first, waits between changes and leaves other modes and settings alone", () => {
    expect(nextMode(mode({ atLimit: false }))).toBeNull();
    expect(nextMode(mode({ sinceChangeMs: 0 }))).toBeNull();
    expect(nextMode(mode({ mode: "auto" }))).toBeNull();
    expect(nextMode(mode({ fallback: false }))).toBeNull();
    expect(nextMode(mode({ room: 74 }))).toBeNull();
  });

  it("goes back once the room drifts past the target the other way", () => {
    expect(nextMode(mode({ mode: "wind", parked: "cold", room: 74 }))).toBeNull();
    expect(nextMode(mode({ mode: "wind", parked: "cold", room: 75 }))).toBe("cold");
    expect(nextMode(mode({ mode: "wind", parked: "hot", room: 73 }))).toBe("hot");
  });

  it("hands the unit back at once when the option is turned off", () => {
    expect(nextMode(mode({ mode: "wind", parked: "cold", fallback: false, sinceChangeMs: 0 }))).toBe("cold");
  });
});

describe("pickMode", () => {
  const pick = (room: number | null, mode: string) => pickMode({ room, target: 74, deadband: 0.5, mode, fallback: false }).to;

  it("cools a warm room and heats a cold one, leaving a mode that already fits", () => {
    expect(pick(77, "hot")).toBe("cold");
    expect(pick(71, "cold")).toBe("hot");
    expect(pick(77, "cold")).toBeNull();
  });

  it("at the target keeps cool or heat, and moves auto, dry or fan only by the room's side", () => {
    expect(pick(74.2, "hot")).toBeNull();
    expect(pick(74.2, "auto")).toBe("cold");
    expect(pick(73.8, "wind")).toBe("hot");
  });

  it("at the target with the fan-only option on, parks on fan only and remembers which way to go back", () => {
    expect(pickMode({ room: 74.2, target: 74, deadband: 0.5, mode: "hot", fallback: true })).toEqual({ to: "wind", park: "cold" });
    expect(pickMode({ room: 73.8, target: 74, deadband: 0.5, mode: "wind", fallback: true })).toEqual({ to: null, park: "hot" });
    expect(pickMode({ room: 77, target: 74, deadband: 0.5, mode: "hot", fallback: true })).toEqual({ to: "cold", park: null });
  });

  it("leaves the mode alone without a room reading", () => {
    expect(pick(null, "hot")).toBeNull();
  });
});

describe("setpointBounds", () => {
  it("keeps the setpoint and its offsets inside what the unit takes", () => {
    expect(setpointBounds(62, 3, "F")).toEqual({ base: 62, lowest: 61, highest: 65 });
    expect(setpointBounds(92, 4, "F")).toEqual({ base: 88, lowest: 88, highest: 88 });
    expect(setpointBounds(24, 2, "C")).toEqual({ base: 24, lowest: 22, highest: 26 });
  });
});

describe("changeoverMode", () => {
  const input = { room: 72, outdoor: null as number | null, target: 74, margin: 1.5, mode: "cold", parked: null, sinceModeMs: 60 * 60_000, minModeMs: 30 * 60_000 };
  it("heats a cold room and cools a warm one, only past the margin", () => {
    expect(changeoverMode(input)).toBe("hot");
    expect(changeoverMode({ ...input, room: 76, mode: "hot" })).toBe("cold");
    expect(changeoverMode({ ...input, room: 73 })).toBeNull();
  });
  it("waits for the mode to run a while, and goes by the parked mode on fan only", () => {
    expect(changeoverMode({ ...input, sinceModeMs: 10 * 60_000 })).toBeNull();
    expect(changeoverMode({ ...input, mode: "wind", parked: "cold" })).toBe("hot");
    expect(changeoverMode({ ...input, mode: "dry" })).toBeNull();
  });
  it("needs twice the margin to go against the weather", () => {
    expect(changeoverMode({ ...input, room: 76, mode: "hot", outdoor: 40 })).toBeNull();
    expect(changeoverMode({ ...input, room: 77.5, mode: "hot", outdoor: 40 })).toBe("cold");
    expect(changeoverMode({ ...input, room: 76, mode: "hot", outdoor: 90 })).toBe("cold");
    expect(changeoverMode({ ...input, outdoor: 90 })).toBeNull();
  });
});
