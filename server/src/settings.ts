import { z } from "zod";
import { db } from "./db";
import { scheduleEntrySchema, validTimezone } from "./schedule";
import { convert } from "./units";

const unit = z.enum(["F", "C"]);
const dataPoint = z.string().regex(/^\d{1,3}$/, "Data point numbers are 1 to 3 digits");

const inRange = (target: number, from: "F" | "C") => {
  const celsius = convert(target, from, "C");
  return celsius >= 10 && celsius <= 35;
};

export const settingsSchema = z
  .object({
    enabled: z.boolean(),
    unit,
    target: z.number(),
    deadband: z.number().min(0.1).max(5),
    maxOffset: z.number().int().min(1).max(10),
    minIntervalMinutes: z.number().int().min(5).max(120),
    fanFallback: z.boolean().default(false),
    changeover: z.boolean().default(true),
    changeoverMargin: z.number().min(0.5).max(10).default(1.5),
    schedule: z.array(scheduleEntrySchema).default([]),
    timezone: z.string().refine(validTimezone, "Unknown timezone").default("UTC"),
    sensor: z.object({
      url: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]),
      unit,
    }),
    // Where the outside temperature comes from: an outdoor sensor if set, else the weather at place (looked up on save)
    outdoor: z
      .object({
        place: z.string().max(100),
        latitude: z.number().min(-90).max(90).nullable(),
        longitude: z.number().min(-180).max(180).nullable(),
        sensorUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]),
        sensorUnit: unit,
      })
      .default({ place: "", latitude: null, longitude: null, sensorUrl: "", sensorUnit: "F" }),
    device: z.object({
      ip: z.union([z.literal(""), z.ipv4()]),
      id: z.string().max(64),
      key: z.string().max(64),
      version: z.enum(["3.3", "3.4", "3.5"]),
      unit,
      scale: z.union([z.literal(1), z.literal(10)]),
      dps: z.object({ power: dataPoint, setpoint: dataPoint, current: dataPoint }),
    }),
  })
  .refine((settings) => inRange(settings.target, settings.unit), { message: "Target must be between 50°F and 95°F (10°C and 35°C)", path: ["target"] })
  .refine((settings) => settings.schedule.every((entry) => entry.target === null || inRange(entry.target, settings.unit)), {
    message: "Schedule targets must be between 50°F and 95°F (10°C and 35°C)",
    path: ["schedule"],
  });

export type Settings = z.infer<typeof settingsSchema>;
export type PublicSettings = Settings & { hasKey: boolean };

export const DEFAULTS: Settings = {
  enabled: false,
  unit: "F",
  target: 74,
  deadband: 0.5,
  maxOffset: 4,
  minIntervalMinutes: 10,
  fanFallback: false,
  changeover: true,
  changeoverMargin: 1.5,
  schedule: [],
  timezone: "UTC",
  sensor: { url: "", unit: "C" },
  outdoor: { place: "", latitude: null, longitude: null, sensorUrl: "", sensorUnit: "F" },
  device: {
    ip: "",
    id: "",
    key: "",
    version: "3.5",
    unit: "C",
    scale: 1,
    dps: { power: "1", setpoint: "2", current: "3" },
  },
};

const storedRow = z.object({ json: z.string() });

export const loadSettings = (): Settings => {
  const row = db.prepare("SELECT json FROM settings WHERE id = 1").get();
  if (row === undefined) return DEFAULTS;
  return settingsSchema.parse(JSON.parse(storedRow.parse(row).json));
};

// An empty key keeps the saved one, so the page never needs to read the key back
export const saveSettings = (input: Settings): Settings => {
  const current = loadSettings();
  const next: Settings = { ...input, device: { ...input.device, key: input.device.key || current.device.key } };
  db.prepare("INSERT INTO settings (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json").run(
    JSON.stringify(next),
  );
  return next;
};

export const toPublic = (settings: Settings): PublicSettings => ({
  ...settings,
  device: { ...settings.device, key: "" },
  hasKey: settings.device.key !== "",
});
