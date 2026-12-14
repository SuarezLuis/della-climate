import { z } from "zod";
import { db } from "./db";
import { readSensor } from "./sensor";
import type { Settings } from "./settings";
import { convert } from "./units";

const places = z.object({ results: z.array(z.object({ name: z.string(), admin1: z.string().optional(), country_code: z.string(), latitude: z.number(), longitude: z.number() })).optional() });
const weather = z.object({ current: z.object({ temperature_2m: z.number() }) });
const past = z.object({ hourly: z.object({ time: z.array(z.number()), temperature_2m: z.array(z.number().nullable()) }) });

const getJson = async (url: string) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`answered HTTP ${response.status}`);
  return response.json();
};

// A town or zip code to coordinates, with the name it matched so Settings shows what was found
export const geocode = async (place: string) => {
  const found = places.parse(await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1`)).results?.[0];
  if (!found) throw new Error(`Couldn't find "${place}"; try a town name or zip code`);
  return { place: [found.name, found.admin1, found.country_code].filter(Boolean).join(", "), latitude: found.latitude, longitude: found.longitude };
};

// The outside temperature in °C: from the outdoor sensor if there is one, else the weather where you are, else null
export const readOutdoor = async ({ outdoor }: Settings): Promise<number | null> => {
  if (outdoor.sensorUrl) return convert(await readSensor(outdoor.sensorUrl), outdoor.sensorUnit, "C");
  if (outdoor.latitude === null || outdoor.longitude === null) return null;
  return weather.parse(await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${outdoor.latitude}&longitude=${outdoor.longitude}&current=temperature_2m`)).current.temperature_2m;
};

// The value at ts, read off a line through hourly points (ascending times in ms); null outside them
type Point = { time: number; value: number };
export const interpolate = (points: Point[], ts: number): number | null => {
  const after = points.findIndex((point) => point.time >= ts);
  const next = points[after];
  if (!next) return null;
  if (next.time === ts) return next.value;
  const previous = points[after - 1];
  if (!previous) return null;
  return previous.value + ((ts - previous.time) / (next.time - previous.time)) * (next.value - previous.value);
};

// Fill readings saved without an outside temperature from the past hourly weather where you are; returns how many.
// Not with an outdoor sensor, whose readings the weather would only stand in for
export const backfillOutdoor = async ({ outdoor }: Settings) => {
  if (outdoor.sensorUrl || outdoor.latitude === null || outdoor.longitude === null) return 0;
  const missing = db.prepare("SELECT ts FROM readings WHERE outdoor IS NULL ORDER BY ts").all() as Array<{ ts: number }>;
  const oldest = missing[0];
  if (!oldest) return 0;
  const days = Math.min(92, Math.ceil((Date.now() - oldest.ts) / 86_400_000) + 1);
  const { hourly } = past.parse(
    await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${outdoor.latitude}&longitude=${outdoor.longitude}&hourly=temperature_2m&past_days=${days}&forecast_days=1&timeformat=unixtime`),
  );
  const points = hourly.time.flatMap((time, i) => {
    const value = hourly.temperature_2m[i];
    return value === null || value === undefined ? [] : [{ time: time * 1000, value }];
  });
  const update = db.prepare("UPDATE readings SET outdoor = ? WHERE ts = ? AND outdoor IS NULL");
  let filled = 0;
  db.exec("BEGIN");
  try {
    for (const { ts } of missing) {
      const value = interpolate(points, ts);
      if (value !== null) filled += Number(update.run(Math.round(value * 10) / 10, ts).changes);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return filled;
};
