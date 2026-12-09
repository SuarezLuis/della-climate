import type { FastifyBaseLogger } from "fastify";
import { FAN_ONLY, nextMode, nextSetpoint, type Parked } from "./control";
import { MODE_DP } from "./controls";
import { db } from "./db";
import { withDevice, type DataPoints, type Device } from "./della";
import { readSensor } from "./sensor";
import { loadSettings, type Settings } from "./settings";
import { convert, type Unit } from "./units";

export type Status = {
  unit: Unit;
  checkedAt: number | null;
  room: number | null;
  power: boolean | null;
  setpoint: number | null;
  unitReading: number | null;
  offset: number | null;
  lastChangeAt: number | null;
  parked: Parked | null;
  dps: DataPoints | null;
  errors: string[];
};

type Steered = { dps: DataPoints; setpoint: number; changed: boolean; parked: Parked | null };

const INTERVAL_MS = 60_000;
const RETENTION_MS = 30 * 24 * 3600_000;

let status: Status = {
  unit: "F",
  checkedAt: null,
  room: null,
  power: null,
  setpoint: null,
  unitReading: null,
  offset: null,
  lastChangeAt: null,
  parked: null,
  dps: null,
  errors: [],
};
let resetPending = true;
let running = false;

// Status temperatures are in the unit of the last check; convert them so a unit switch shows at once
export const inUnit = (current: Status, unit: Unit): Status => {
  if (current.unit === unit) return current;
  const to = (value: number | null) => (value === null ? null : convert(value, current.unit, unit));
  return { ...current, unit, room: to(current.room), setpoint: to(current.setpoint), unitReading: to(current.unitReading) };
};

export const getStatus = (unit: Unit) => inUnit(status, unit);

// The next check sets the unit straight to the target, dropping any offset built up so far
export const requestReset = () => {
  resetPending = true;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const deviceNumber = (dps: DataPoints, dataPoint: string, scale: number) => {
  const raw = dps[dataPoint];
  return typeof raw === "number" ? raw / scale : null;
};

// Units like the Della send the setpoint in tenths but the room temperature in whole degrees, so the scale is only the setpoint's
// ponytail: current reading assumed whole degrees; add a separate scale if a unit sends it in tenths
export const unitReading = (dps: DataPoints, settings: Settings) => deviceNumber(dps, settings.device.dps.current, 1);

// The mode steering switched away from when it parked the unit on fan only, kept across restarts
const loadParked = (): Parked | null => {
  const row = db.prepare("SELECT value FROM state WHERE key = 'parked'").get();
  const value = row?.value;
  return value === "cold" || value === "hot" ? value : null;
};

const saveParked = (mode: Parked | null) => {
  if (mode) db.prepare("INSERT OR REPLACE INTO state (key, value) VALUES ('parked', ?)").run(mode);
  else db.prepare("DELETE FROM state WHERE key = 'parked'").run();
};

const readRoom = async (settings: Settings) => {
  if (!settings.sensor.url) return null;
  return convert(await readSensor(settings.sensor.url), settings.sensor.unit, settings.unit);
};

export const steer = async (device: Device, settings: Settings, room: number | null, now: number): Promise<Steered> => {
  const { dps: dataPoints, scale, unit } = settings.device;
  const dps = await device.read();
  const current = deviceNumber(dps, dataPoints.setpoint, scale);
  if (current === null) {
    throw new Error(`data point ${dataPoints.setpoint} is not a number, so it is not the setpoint; check the data points in Settings`);
  }
  let parked = loadParked();
  const unchanged = () => ({ dps, setpoint: current, changed: false, parked });
  if (dps[dataPoints.power] !== true) return unchanged();

  const mode = dps[MODE_DP];
  // Changing the mode by hand while parked wins: forget the mode to go back to
  if (parked && mode !== FAN_ONLY) {
    parked = null;
    saveParked(null);
  }
  const switchMode = async (to: string, park: Parked | null): Promise<Steered> => {
    await device.write({ [MODE_DP]: to });
    saveParked(park);
    return { dps: { ...dps, [MODE_DP]: to }, setpoint: current, changed: true, parked: park };
  };
  const base = Math.round(convert(settings.target, settings.unit, unit));
  const timing = { sinceChangeMs: now - (status.lastChangeAt ?? 0), minIntervalMs: settings.minIntervalMinutes * 60_000 };
  const modeInput = { fallback: settings.enabled && settings.fanFallback, room, target: settings.target, deadband: settings.deadband, mode, ...timing };

  if (parked || !settings.enabled) {
    const back = nextMode({ ...modeInput, parked, atLimit: false });
    return back ? switchMode(back, null) : unchanged();
  }

  const next = resetPending
    ? base
    : nextSetpoint({ room, target: settings.target, deadband: settings.deadband, base, current, maxOffset: settings.maxOffset, ...timing });
  resetPending = false;
  if (next !== current) {
    await device.write({ [dataPoints.setpoint]: next * scale });
    return { dps: { ...dps, [dataPoints.setpoint]: next * scale }, setpoint: next, changed: true, parked };
  }

  const atLimit = mode === "cold" ? current >= base + settings.maxOffset : current <= base - settings.maxOffset;
  const to = nextMode({ ...modeInput, parked: null, atLimit });
  return to && (mode === "cold" || mode === "hot") ? switchMode(to, mode) : unchanged();
};

const record = (now: number, settings: Settings, room: number | null, steered: Steered | null) => {
  const { dps: dataPoints, unit } = settings.device;
  const celsius = (value: number | null, from: Unit) => (value === null ? null : convert(value, from, "C"));
  const reading = steered ? unitReading(steered.dps, settings) : null;
  const power = steered ? Number(steered.dps[dataPoints.power] === true) : null;
  db.prepare("INSERT OR REPLACE INTO readings (ts, room, unit_temp, target, setpoint, power) VALUES (?, ?, ?, ?, ?, ?)").run(
    now,
    celsius(room, settings.unit),
    celsius(reading, unit),
    convert(settings.target, settings.unit, "C"),
    celsius(steered?.setpoint ?? null, unit),
    power,
  );
  db.prepare("DELETE FROM readings WHERE ts < ?").run(now - RETENTION_MS);
};

const toStatus = (now: number, settings: Settings, room: number | null, steered: Steered | null, errors: string[]): Status => {
  const { dps: dataPoints, unit } = settings.device;
  const toApp = (value: number | null) => (value === null ? null : convert(value, unit, settings.unit));
  return {
    unit: settings.unit,
    checkedAt: now,
    room,
    power: steered ? steered.dps[dataPoints.power] === true : null,
    setpoint: toApp(steered?.setpoint ?? null),
    unitReading: toApp(steered ? unitReading(steered.dps, settings) : null),
    offset: steered ? steered.setpoint - Math.round(convert(settings.target, settings.unit, unit)) : null,
    lastChangeAt: steered?.changed ? now : status.lastChangeAt,
    parked: steered ? steered.parked : status.parked,
    dps: steered?.dps ?? null,
    errors,
  };
};

export const tick = async (log: FastifyBaseLogger) => {
  if (running) return;
  running = true;
  try {
    const settings = loadSettings();
    const now = Date.now();
    const errors: string[] = [];
    const room = await readRoom(settings).catch((error: unknown) => {
      errors.push(`Room sensor: ${message(error)}`);
      return null;
    });
    const { ip, id, key } = settings.device;
    const steered =
      ip && id && key
        ? await withDevice(settings.device, (device) => steer(device, settings, room, now)).catch((error: unknown) => {
            errors.push(`Mini-split: ${message(error)}`);
            return null;
          })
        : null;

    record(now, settings, room, steered);
    status = toStatus(now, settings, room, steered, errors);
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
