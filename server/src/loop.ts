import type { FastifyBaseLogger } from "fastify";
import { changeoverMode, FAN_ONLY, nextMode, nextSetpoint, pickMode, setpointBounds, type Parked } from "./control";
import { keepFlags, MODE_DP } from "./controls";
import { db } from "./db";
import { withDevice, type DataPoints, type Device } from "./della";
import { readOutdoor } from "./outdoor";
import { readSensor } from "./sensor";
import { dueEntries } from "./schedule";
import { loadSettings, saveSettings, type Settings } from "./settings";
import { convert, convertDelta, type Unit } from "./units";

export type Status = {
  unit: Unit;
  checkedAt: number | null;
  room: number | null;
  outdoor: number | null;
  power: boolean | null;
  setpoint: number | null;
  unitReading: number | null;
  offset: number | null;
  lastChangeAt: number | null;
  parked: Parked | null;
  manualAt: number | null;
  flags: Record<string, boolean>;
  dps: DataPoints | null;
  errors: string[];
};

type Steered = { dps: DataPoints; setpoint: number; changed: boolean; parked: Parked | null; manualAt: number | null };

const INTERVAL_MS = 60_000;
const RETENTION_MS = 30 * 24 * 3600_000;

let status: Status = {
  unit: "F",
  checkedAt: null,
  room: null,
  outdoor: null,
  power: null,
  setpoint: null,
  unitReading: null,
  offset: null,
  lastChangeAt: null,
  parked: null,
  manualAt: null,
  flags: {},
  dps: null,
  errors: [],
};
let resetPending = true;
let pickModePending = false;
let running = false;

// Status temperatures are in the unit of the last check; convert them so a unit switch shows at once
export const inUnit = (current: Status, unit: Unit): Status => {
  if (current.unit === unit) return current;
  const to = (value: number | null) => (value === null ? null : convert(value, current.unit, unit));
  return { ...current, unit, room: to(current.room), outdoor: to(current.outdoor), setpoint: to(current.setpoint), unitReading: to(current.unitReading) };
};

// Take over is a reset that also puts the unit in the mode the room needs, so it isn't left heating a warm room
export const requestTakeOver = () => {
  requestReset();
  pickModePending = true;
};

export const getStatus = (unit: Unit) => inUnit(status, unit);

// Any change made in the app puts the app back in charge: the next check sets the unit straight to the target,
// dropping any offset built up so far and any manual change it had stepped back for
export const requestReset = () => {
  resetPending = true;
  saveState("manual", null);
  saveState("sent", null);
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const deviceNumber = (dps: DataPoints, dataPoint: string, scale: number) => {
  const raw = dps[dataPoint];
  return typeof raw === "number" ? raw / scale : null;
};

// Units like the Della send the setpoint in tenths but the room temperature in whole degrees, so the scale is only the setpoint's
// ponytail: current reading assumed whole degrees; add a separate scale if a unit sends it in tenths
export const unitReading = (dps: DataPoints, settings: Settings) => deviceNumber(dps, settings.device.dps.current, 1);

// Steering state kept across restarts: parked (the mode left for fan only), sent (the last setpoint written,
// in the unit's degrees), manual (when someone else changed the setpoint), scheduled (the last schedule check),
// flags (the feature switches to keep across mode changes), mode (the mode last seen, to notice a change) and modeAt (when it last changed)
type StateKey = "parked" | "sent" | "manual" | "scheduled" | "flags" | "mode" | "modeAt";

// How long a mode runs before steering may switch between cool and heat
const MIN_MODE_MS = 30 * 60_000;

const loadState = (key: StateKey) => {
  const value = db.prepare("SELECT value FROM state WHERE key = ?").get(key)?.value;
  return typeof value === "string" ? value : null;
};

const saveState = (key: StateKey, value: string | number | null) => {
  if (value === null) db.prepare("DELETE FROM state WHERE key = ?").run(key);
  else db.prepare("INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)").run(key, String(value));
};

const loadParked = (): Parked | null => {
  const value = loadState("parked");
  return value === "cold" || value === "hot" ? value : null;
};

const saveParked = (mode: Parked | null) => saveState("parked", mode);

const loadManual = () => {
  const value = loadState("manual");
  return value === null ? null : Number(value);
};

const loadFlags = (): Record<string, boolean> => JSON.parse(loadState("flags") ?? "{}");

// A switch set in the app, kept for when the unit is in a mode that takes it
export const rememberFlag = (name: string, on: boolean) => {
  const flags = { ...loadFlags(), [name]: on };
  saveState("flags", JSON.stringify(flags));
  status = { ...status, flags };
};

// The unit drops some switches on a mode change, whoever made it; put the remembered ones back
export const restoreFlags = async (device: Device) => {
  const dps = await device.read();
  const mode = String(dps[MODE_DP]);
  const last = loadState("mode");
  saveState("mode", mode);
  if (last !== mode) saveState("modeAt", Date.now());
  const { wanted, write } = keepFlags(dps, loadFlags(), last !== null && last !== mode);
  saveState("flags", JSON.stringify(wanted));
  if (write) await device.write(write);
};

// After downtime, only entries from the last few minutes still apply: a stale 6:30 wake-up shouldn't fire at noon
const SCHEDULE_CATCH_UP_MS = 10 * 60_000;

// The latest due target and power change; a new target is saved like any change made in the app, so the app takes over
const runSchedule = (settings: Settings, now: number) => {
  const last = Number(loadState("scheduled") ?? now);
  saveState("scheduled", now);
  const due = dueEntries(settings.schedule, settings.timezone, Math.max(last, now - SCHEDULE_CATCH_UP_MS), now);
  if (due.length === 0) return { settings, power: null, ran: false };
  const target = due.findLast((entry) => entry.target !== null)?.target ?? settings.target;
  requestReset();
  return { settings: target === settings.target ? settings : saveSettings({ ...settings, target }), power: due.findLast((entry) => entry.power !== null)?.power ?? null, ran: true };
};

const readRoom = async (settings: Settings) => {
  if (!settings.sensor.url) return null;
  return convert(await readSensor(settings.sensor.url), settings.sensor.unit, settings.unit);
};

export const steer = async (device: Device, settings: Settings, room: number | null, now: number, outdoor: number | null = null): Promise<Steered> => {
  const { dps: dataPoints, scale, unit } = settings.device;
  const dps = await device.read();
  const current = deviceNumber(dps, dataPoints.setpoint, scale);
  if (current === null) {
    throw new Error(`data point ${dataPoints.setpoint} is not a number, so it is not the setpoint; check the data points in Settings`);
  }
  let parked = loadParked();
  let manualAt = loadManual();
  let modeChanged = false;
  const unchanged = () => ({ dps, setpoint: current, changed: modeChanged, parked, manualAt });
  if (dps[dataPoints.power] !== true) {
    pickModePending = false;
    return unchanged();
  }

  // A setpoint the app didn't send means someone changed it on the remote or in another app: step back until Take over
  const sent = loadState("sent");
  if (settings.enabled && manualAt === null && sent !== null && Number(sent) !== current) {
    manualAt = now;
    saveState("manual", now);
    parked = null;
    saveParked(null);
  }
  if (manualAt !== null) return unchanged();

  if (pickModePending) {
    pickModePending = false;
    const { to, park } = settings.enabled ? pickMode({ room, target: settings.target, deadband: settings.deadband, mode: dps[MODE_DP], fallback: settings.fanFallback }) : { to: null, park: null };
    if (to) {
      await device.write({ [MODE_DP]: to });
      dps[MODE_DP] = to;
      modeChanged = true;
    }
    parked = park;
    saveParked(park);
  }

  const mode = dps[MODE_DP];
  // Changing the mode by hand while parked wins: forget the mode to go back to
  if (parked && mode !== FAN_ONLY) {
    parked = null;
    saveParked(null);
  }
  const switchMode = async (to: string, park: Parked | null): Promise<Steered> => {
    await device.write({ [MODE_DP]: to });
    saveParked(park);
    return { dps: { ...dps, [MODE_DP]: to }, setpoint: current, changed: true, parked: park, manualAt };
  };
  const { base, lowest, highest } = setpointBounds(Math.round(convert(settings.target, settings.unit, unit)), settings.maxOffset, unit);

  // The weather turned: switch between cool and heat, starting over from the target
  const changeTo =
    settings.enabled && settings.changeover
      ? changeoverMode({ room, outdoor, target: settings.target, margin: settings.changeoverMargin, mode, parked, sinceModeMs: now - Number(loadState("modeAt") ?? 0), minModeMs: MIN_MODE_MS })
      : null;
  if (changeTo) {
    await device.write({ [MODE_DP]: changeTo });
    await device.write({ [dataPoints.setpoint]: base * scale });
    saveState("sent", base);
    saveParked(null);
    resetPending = false;
    return { dps: { ...dps, [MODE_DP]: changeTo, [dataPoints.setpoint]: base * scale }, setpoint: base, changed: true, parked: null, manualAt };
  }
  const timing = { sinceChangeMs: now - (status.lastChangeAt ?? 0), minIntervalMs: settings.minIntervalMinutes * 60_000 };
  const modeInput = { fallback: settings.enabled && settings.fanFallback, room, target: settings.target, deadband: settings.deadband, mode, ...timing };

  if (parked || !settings.enabled) {
    const back = nextMode({ ...modeInput, parked, atLimit: false });
    return back ? switchMode(back, null) : unchanged();
  }

  const next = resetPending
    ? base
    : Math.min(
        highest,
        Math.max(
          lowest,
          nextSetpoint({ room, target: settings.target, deadband: settings.deadband, base, current, maxOffset: settings.maxOffset, degree: convertDelta(1, settings.unit, unit), reading: unitReading(dps, settings), ...timing }),
        ),
      );
  resetPending = false;
  if (next !== current) {
    await device.write({ [dataPoints.setpoint]: next * scale });
    saveState("sent", next);
    return { dps: { ...dps, [dataPoints.setpoint]: next * scale }, setpoint: next, changed: true, parked, manualAt };
  }
  saveState("sent", current);

  const atLimit = mode === "cold" ? current >= highest : current <= lowest;
  const to = nextMode({ ...modeInput, parked: null, atLimit });
  return to && (mode === "cold" || mode === "hot") ? switchMode(to, mode) : unchanged();
};

const record = (now: number, settings: Settings, room: number | null, outdoor: number | null, steered: Steered | null) => {
  const { dps: dataPoints, unit } = settings.device;
  const celsius = (value: number | null, from: Unit) => (value === null ? null : convert(value, from, "C"));
  const reading = steered ? unitReading(steered.dps, settings) : null;
  const power = steered ? Number(steered.dps[dataPoints.power] === true) : null;
  db.prepare("INSERT OR REPLACE INTO readings (ts, room, unit_temp, target, setpoint, power, outdoor) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    now,
    celsius(room, settings.unit),
    celsius(reading, unit),
    convert(settings.target, settings.unit, "C"),
    celsius(steered?.setpoint ?? null, unit),
    power,
    celsius(outdoor, settings.unit),
  );
  db.prepare("DELETE FROM readings WHERE ts < ?").run(now - RETENTION_MS);
};

const toStatus = (now: number, settings: Settings, room: number | null, outdoor: number | null, steered: Steered | null, errors: string[]): Status => {
  const { dps: dataPoints, unit } = settings.device;
  const toApp = (value: number | null) => (value === null ? null : convert(value, unit, settings.unit));
  return {
    unit: settings.unit,
    checkedAt: now,
    room,
    outdoor,
    power: steered ? steered.dps[dataPoints.power] === true : null,
    setpoint: toApp(steered?.setpoint ?? null),
    unitReading: toApp(steered ? unitReading(steered.dps, settings) : null),
    offset: steered ? steered.setpoint - Math.round(convert(settings.target, settings.unit, unit)) : null,
    lastChangeAt: steered?.changed ? now : status.lastChangeAt,
    parked: steered ? steered.parked : status.parked,
    manualAt: steered ? steered.manualAt : status.manualAt,
    flags: loadFlags(),
    dps: steered?.dps ?? null,
    errors,
  };
};

export const tick = async (log: FastifyBaseLogger) => {
  if (running) return;
  running = true;
  try {
    const now = Date.now();
    const { settings, power, ran } = runSchedule(loadSettings(), now);
    if (ran) log.info({ power, target: settings.target }, "Schedule ran");
    const errors: string[] = [];
    const room = await readRoom(settings).catch((error: unknown) => {
      errors.push(`Room sensor: ${message(error)}`);
      return null;
    });
    const outdoorCelsius = await readOutdoor(settings).catch((error: unknown) => {
      errors.push(`Outside temperature: ${message(error)}`);
      return null;
    });
    const outdoor = outdoorCelsius === null ? null : convert(outdoorCelsius, "C", settings.unit);
    // A missed weather read mustn't drop the weather check from changeover: steer on the last hour's reading
    const lastOutdoor = db.prepare("SELECT outdoor FROM readings WHERE ts > ? AND outdoor IS NOT NULL ORDER BY ts DESC LIMIT 1").get(now - 3600_000) as { outdoor: number } | undefined;
    const steerOutdoor = outdoor ?? (lastOutdoor ? convert(lastOutdoor.outdoor, "C", settings.unit) : null);
    const { ip, id, key } = settings.device;
    const steered =
      ip && id && key
        ? // ponytail: a scheduled power change is lost if the unit can't be reached that minute; retry if that bites
          await withDevice(settings.device, async (device) => {
            if (power) await device.write({ [settings.device.dps.power]: power === "on" });
            await restoreFlags(device);
            return steer(device, settings, room, now, steerOutdoor);
          }).catch((error: unknown) => {
            errors.push(`Mini-split: ${message(error)}`);
            return null;
          })
        : null;

    record(now, settings, room, outdoor, steered);
    status = toStatus(now, settings, room, outdoor, steered, errors);
    if (errors.length > 0) log.warn({ errors }, "Climate check had errors");
    if (steered?.changed) log.info({ setpoint: steered.setpoint, parked: steered.parked }, "Mini-split changed");
  } finally {
    running = false;
  }
};

export const startLoop = (log: FastifyBaseLogger) => {
  const run = () => tick(log).catch((error: unknown) => log.error({ err: error }, "Climate check failed"));
  void run();
  setInterval(run, INTERVAL_MS);
};
