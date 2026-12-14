import { beforeEach, describe, expect, it } from "vitest";
import type { DataPoints, Device } from "./della";
import { inUnit, requestReset, requestTakeOver, steer, unitReading, type Status } from "./loop";
import { db } from "./db";
import { DEFAULTS, type Settings } from "./settings";

const fakeDevice = (dps: DataPoints) => {
  const writes: Array<[string, unknown]> = [];
  const device: Device = {
    read: async () => dps,
    write: async (values) => {
      for (const [dataPoint, value] of Object.entries(values)) writes.push([dataPoint, value]);
    },
  };
  return { device, writes };
};

const settings = (overrides: Partial<Settings> = {}): Settings => ({ ...DEFAULTS, enabled: true, target: 74, ...overrides });

describe("steer", () => {
  beforeEach(requestReset);

  it("sets the target straight away after a reset", async () => {
    const { device, writes } = fakeDevice({ "1": true, "2": 20 });
    const result = await steer(device, settings(), 80, Date.now());
    expect(writes).toEqual([["2", 23]]);
    expect(result.changed).toBe(true);
  });

  it("then nudges the setpoint from the room reading", async () => {
    await steer(fakeDevice({ "1": true, "2": 20 }).device, settings(), 74, Date.now());
    const { device, writes } = fakeDevice({ "1": true, "2": 23 });
    await steer(device, settings(), 76, Date.now());
    expect(writes).toEqual([["2", 22]]);
  });

  it("writes tenths when the unit sends them", async () => {
    const { device, writes } = fakeDevice({ "1": true, "2": 200 });
    await steer(device, settings({ device: { ...DEFAULTS.device, scale: 10 } }), 74, Date.now());
    expect(writes).toEqual([["2", 230]]);
  });

  it("leaves the unit alone when steering is off or the unit is off", async () => {
    const off = fakeDevice({ "1": false, "2": 20 });
    await steer(off.device, settings(), 80, Date.now());
    const disabled = fakeDevice({ "1": true, "2": 20 });
    await steer(disabled.device, settings({ enabled: false }), 80, Date.now());
    expect([...off.writes, ...disabled.writes]).toEqual([]);
  });

  it("refuses a setpoint data point that is not a number", async () => {
    const { device } = fakeDevice({ "1": true, "2": "cold" });
    await expect(steer(device, settings(), 74, Date.now())).rejects.toThrow("data point 2 is not a number");
  });

  it("reads the unit's own temperature in whole degrees even when the setpoint is in tenths", () => {
    const tenths = settings({ device: { ...DEFAULTS.device, scale: 10 } });
    expect(unitReading({ "2": 810, "3": 77 }, tenths)).toBe(77);
  });
});

// Pretend steering itself walked the setpoint here, so the jump doesn't read as a manual change
const sentSetpoint = (value: number) => db.prepare("INSERT OR REPLACE INTO state (key, value) VALUES ('sent', ?)").run(String(value));

describe("manual changes", () => {
  beforeEach(requestReset);

  it("steps back when the setpoint changes outside the app, until Take over", async () => {
    await steer(fakeDevice({ "1": true, "2": 23 }).device, settings(), 74, Date.now());
    const remote = fakeDevice({ "1": true, "2": 25 });
    expect((await steer(remote.device, settings(), 80, Date.now())).manualAt).not.toBeNull();
    expect(remote.writes).toEqual([]);

    requestReset();
    const back = fakeDevice({ "1": true, "2": 25 });
    expect((await steer(back.device, settings(), 80, Date.now())).manualAt).toBeNull();
    expect(back.writes).toEqual([["2", 23]]);
  });

  it("Take over also puts a heating unit in a warm room back in cool", async () => {
    requestTakeOver();
    const heating = fakeDevice({ "1": true, "2": 25, "4": "hot" });
    await steer(heating.device, settings(), 80, Date.now());
    expect(heating.writes).toEqual([
      ["4", "cold"],
      ["2", 23],
    ]);
  });
});

describe("fan-only fallback", () => {
  beforeEach(requestReset);
  const fallback = settings({ fanFallback: true, changeover: false });

  it("parks a cooling unit on fan only at the setpoint limit, then puts it back in cool", async () => {
    await steer(fakeDevice({ "1": true, "2": 23, "4": "cold" }).device, fallback, 74, Date.now());
    sentSetpoint(27);
    const cold = fakeDevice({ "1": true, "2": 27, "4": "cold" });
    expect((await steer(cold.device, fallback, 70, Date.now())).parked).toBe("cold");
    expect(cold.writes).toEqual([["4", "wind"]]);

    const fan = fakeDevice({ "1": true, "2": 27, "4": "wind" });
    expect((await steer(fan.device, fallback, 76, Date.now())).parked).toBeNull();
    expect(fan.writes).toEqual([["4", "cold"]]);
  });

  it("forgets the parked mode when someone changes the mode by hand", async () => {
    await steer(fakeDevice({ "1": true, "2": 23, "4": "cold" }).device, fallback, 74, Date.now());
    sentSetpoint(27);
    await steer(fakeDevice({ "1": true, "2": 27, "4": "cold" }).device, fallback, 70, Date.now());
    const manual = fakeDevice({ "1": true, "2": 27, "4": "dry" });
    const result = await steer(manual.device, fallback, 76, Date.now());
    expect(result.parked).toBeNull();
    expect(manual.writes.filter(([dataPoint]) => dataPoint === "4")).toEqual([]);
  });
});

describe("cool/heat changeover", () => {
  beforeEach(requestReset);

  it("switches a cooling unit in a cold room to heat and starts over from the target", async () => {
    await steer(fakeDevice({ "1": true, "2": 23, "4": "cold" }).device, settings({ changeover: false }), 74, Date.now());
    sentSetpoint(26);
    const cooling = fakeDevice({ "1": true, "2": 26, "4": "cold" });
    expect((await steer(cooling.device, settings(), 72, Date.now())).setpoint).toBe(23);
    expect(cooling.writes).toEqual([
      ["4", "hot"],
      ["2", 23],
    ]);
  });

  it("stays put within the margin", async () => {
    await steer(fakeDevice({ "1": true, "2": 23, "4": "cold" }).device, settings(), 74, Date.now());
    sentSetpoint(26);
    const cooling = fakeDevice({ "1": true, "2": 26, "4": "cold" });
    await steer(cooling.device, settings(), 73, Date.now());
    expect(cooling.writes.filter(([dataPoint]) => dataPoint === "4")).toEqual([]);
  });
});

describe("inUnit", () => {
  it("converts the last check's temperatures to the unit now shown", () => {
    const status: Status = {
      unit: "C",
      checkedAt: 1,
      room: 25,
      outdoor: null,
      power: true,
      setpoint: 20,
      unitReading: null,
      offset: null,
      lastChangeAt: null,
      parked: null,
      manualAt: null,
      flags: {},
      dps: null,
      errors: [],
    };
    expect(inUnit(status, "F")).toMatchObject({ unit: "F", room: 77, setpoint: 68, unitReading: null });
    expect(inUnit(status, "C")).toBe(status);
  });
});
