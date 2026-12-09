import { z } from "zod";

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const scheduleEntrySchema = z
  .object({
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 06:30"),
    days: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day for each entry"),
    target: z.number().nullable(),
    power: z.enum(["on", "off"]).nullable(),
  })
  .refine((entry) => entry.target !== null || entry.power !== null, { message: "Each entry must set a target or turn the unit on or off" });

export type ScheduleEntry = z.infer<typeof scheduleEntrySchema>;

export const validTimezone = (timeZone: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
};

// Day (0 = Sunday) and HH:MM on the wall clock in the user's timezone; the container itself runs on UTC
const wallClock = (ts: number, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ts);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: DAYS.indexOf(part("weekday")), time: `${part("hour")}:${part("minute")}` };
};

// Entries whose time came up in (from, to], oldest first. Stepping minute by minute keeps DST changes right.
export const dueEntries = (schedule: ScheduleEntry[], timeZone: string, from: number, to: number) => {
  const due: ScheduleEntry[] = [];
  for (let minute = Math.floor(from / 60_000) * 60_000 + 60_000; minute <= to; minute += 60_000) {
    const { day, time } = wallClock(minute, timeZone);
    due.push(...schedule.filter((entry) => entry.time === time && entry.days.includes(day)));
  }
  return due;
};
