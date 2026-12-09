import { describe, expect, it } from "vitest";
import { CONTROLS, currentValue, faults, flagOn, planControl } from "./controls";

const vertical = CONTROLS.find((control) => control.name === "vertical")!;

describe("controls", () => {
  it("writes the flow and clears the fixed position together", () => {
    expect(planControl("vertical", "flow-1")?.({})).toEqual({ "113": "1", "126": "0" });
    expect(planControl("vertical", "fix-5")?.({})).toEqual({ "113": "0", "126": "5" });
  });

  it("reads the live value back from the unit's data points", () => {
    expect(currentValue(vertical, { "113": "0", "126": "5" })).toBe("fix-5");
    expect(currentValue(vertical, { "113": "2", "126": "0" })).toBe("flow-2");
    expect(currentValue(vertical, { "113": "0", "126": "0" })).toBe("auto");
    expect(currentValue(vertical, { "113": "9", "126": "0" })).toBeNull();
  });

  it("flips only its own bit in the packed switches", () => {
    expect(planControl("display", "off")?.({ "123": "0018" })).toEqual({ "123": "0010" });
    expect(planControl("softWind", "on")?.({ "4": "cold", "123": "0018" })).toEqual({ "123": "8018" });
    expect(() => planControl("softWind", "on")?.({ "4": "hot", "123": "0018" })).toThrow("Soft wind only works in Cool mode");
    expect(() => planControl("antiMildew", "on")?.({ "4": "wind", "123": "0018" })).toThrow("Cool or Dry");
    expect(planControl("antiMildew", "off")?.({ "4": "hot", "123": "0118" })).toEqual({ "123": "0018" });
    expect(flagOn({ "123": "0118" }, 0x0100)).toBe(true);
    expect(flagOn({ "123": "0018" }, 0x0020)).toBe(false);
  });

  it("decodes fault bitmaps into the unit's codes", () => {
    expect(faults({ "20": 0, "122": 0 })).toEqual([]);
    expect(faults({ "20": 0b101, "122": 1 })).toEqual(["E0", "E2", "P6"]);
  });

  it("writes numbers as numbers", () => {
    expect(planControl("ecoTemp", "28")?.({})).toEqual({ "130": 28 });
  });

  it("knows which fixed positions each airflow option covers, for the picture", () => {
    const covers = (value: string) => vertical.options.find((option) => option.value === value)?.covers;
    expect(covers("flow-2")).toEqual([1, 3]);
    expect(covers("fix-4")).toEqual([4, 4]);
  });

  it("rejects names and values it doesn't know", () => {
    expect(planControl("vertical", "flow-9")).toBeUndefined();
    expect(planControl("display", "maybe")).toBeUndefined();
    expect(planControl("nope", "on")).toBeUndefined();
  });
});
