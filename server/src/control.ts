import type { Unit } from "./units";

// The setpoints the unit takes (Della Optima manual: 61–88°F / 16–31°C); it doesn't answer a write outside them
const SETPOINT_RANGE = { F: [61, 88], C: [16, 31] } as const;

// The setpoint to send for the target and how far steering may move it, all inside what the unit takes
export const setpointBounds = (base: number, maxOffset: number, unit: Unit) => {
  const [lowestTaken, highestTaken] = SETPOINT_RANGE[unit];
  const clamp = (value: number) => Math.min(highestTaken, Math.max(lowestTaken, value));
  return { base: clamp(base), lowest: clamp(base - maxOffset), highest: clamp(base + maxOffset) };
};

export type ControlInput = {
  room: number | null;
  target: number;
  deadband: number;
  base: number;
  current: number;
  maxOffset: number;
  sinceChangeMs: number;
  minIntervalMs: number;
  // The unit's degrees per degree of the room reading (1.8 for a °F unit read in °C); 1 when they match
  degree?: number;
  // What the unit's own sensor reads, in its degrees: a step starts from past it and the target, so the unit acts on the first change
  reading?: number | null;
};

// Too warm means a lower setpoint and too cold a higher one, in heat, cool and auto alike.
// Far off, the setpoint jumps by the size of the gap past the deadband; close in, it moves a degree at a time
export const nextSetpoint = (input: ControlInput): number => {
  if (input.room === null) return input.base;
  if (input.sinceChangeMs < input.minIntervalMs) return input.current;
  const error = input.room - input.target;
  const past = Math.abs(error) - input.deadband;
  const step = past > 0 ? Math.sign(-error) * Math.max(1, Math.round(past * (input.degree ?? 1))) : 0;
  const lowest = input.base - input.maxOffset;
  const highest = input.base + input.maxOffset;
  const reading = input.reading ?? input.current;
  // Turning around starts from the target, so a unit that pushed hard stops on the first step instead of a degree at a time
  const from = step > 0 ? Math.max(input.current, reading, input.base) : step < 0 ? Math.min(input.current, reading, input.base) : input.current;
  return Math.min(highest, Math.max(lowest, from + step));
};

export const FAN_ONLY = "wind";
export type Parked = "cold" | "hot";

export type ModeInput = {
  fallback: boolean;
  room: number | null;
  target: number;
  deadband: number;
  mode: unknown;
  parked: Parked | null;
  atLimit: boolean;
  sinceChangeMs: number;
  minIntervalMs: number;
};

// The mode to switch to, or null to leave it. Fan only is a last resort: the inverter runs best left to modulate,
// so the unit parks only once the setpoint has no room left to nudge, and goes back once the room drifts past the target
export const nextMode = (input: ModeInput): string | null => {
  const { parked, mode } = input;
  if (parked && !input.fallback) return parked;
  if (input.room === null || input.sinceChangeMs < input.minIntervalMs) return null;
  const error = input.room - input.target;
  if (parked) return (parked === "cold" ? error > input.deadband : error < -input.deadband) ? parked : null;
  if (!input.fallback || !input.atLimit) return null;
  if (mode === "cold" && error < -input.deadband) return FAN_ONLY;
  if (mode === "hot" && error > input.deadband) return FAN_ONLY;
  return null;
};

// The mode Take over puts the unit in: cool a warm room, heat a cold one. At the target, with the fan-only option on,
// it parks on fan only (park says which mode to go back to once the room drifts); otherwise cool or heat stays as is and
// anything else goes by which side the room is on. Never auto, which steers poorly. to: null means leave the mode alone
export const pickMode = (input: { room: number | null; target: number; deadband: number; mode: unknown; fallback: boolean }) => {
  if (input.room === null) return { to: null, park: null };
  const error = input.room - input.target;
  const side: Parked = error >= 0 ? "cold" : "hot";
  if (Math.abs(error) <= input.deadband && input.fallback) return { to: input.mode === FAN_ONLY ? null : FAN_ONLY, park: side };
  const keep = input.mode === "cold" || input.mode === "hot" ? input.mode : null;
  const want: Parked = error > input.deadband ? "cold" : error < -input.deadband ? "hot" : (keep ?? side);
  return { to: want === input.mode ? null : want, park: null };
};

// Cool or Heat that steering may switch to, or null to stay. The room has to be past the margin on the wrong side
// and the mode has to have run a while, so a cold morning and a hot noon don't make it flip back and forth.
// Against the weather (cooling when it's colder outside than the room, heating when it's warmer) the margin doubles,
// since the room tends to get there on its own; sun through a window can still call for cooling on a cold day.
// From fan only (parked), it goes by the mode it parked from
export const changeoverMode = (input: {
  room: number | null;
  outdoor: number | null;
  target: number;
  margin: number;
  mode: unknown;
  parked: Parked | null;
  sinceModeMs: number;
  minModeMs: number;
}): Parked | null => {
  const { room, outdoor, margin } = input;
  if (room === null || input.sinceModeMs < input.minModeMs) return null;
  const mode = input.mode === FAN_ONLY ? input.parked : input.mode;
  const error = room - input.target;
  if (mode === "cold" && error < -(outdoor !== null && outdoor > room ? 2 * margin : margin)) return "hot";
  if (mode === "hot" && error > (outdoor !== null && outdoor < room ? 2 * margin : margin)) return "cold";
  return null;
};

export type Steering = "watching" | "unreachable" | "off" | "manual" | "no-sensor" | "fan" | "cooler" | "warmer" | "holding";

// What the app is sending right now; offset is the unit's setpoint minus your target, in the unit's degrees
export const steering = (state: { enabled: boolean; power: boolean | null; room: number | null; offset: number | null; parked: Parked | null; manual: boolean }): Steering => {
  if (!state.enabled) return "watching";
  if (state.power === null || state.offset === null) return "unreachable";
  if (!state.power) return "off";
  if (state.manual) return "manual";
  if (state.room === null) return "no-sensor";
  if (state.parked) return "fan";
  return state.offset < 0 ? "cooler" : state.offset > 0 ? "warmer" : "holding";
};
