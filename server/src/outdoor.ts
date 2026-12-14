import { z } from "zod";
import { readSensor } from "./sensor";
import type { Settings } from "./settings";
import { convert } from "./units";

const places = z.object({ results: z.array(z.object({ name: z.string(), admin1: z.string().optional(), country_code: z.string(), latitude: z.number(), longitude: z.number() })).optional() });
const weather = z.object({ current: z.object({ temperature_2m: z.number() }) });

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
