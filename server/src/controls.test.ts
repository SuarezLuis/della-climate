import { describe, expect, it } from "vitest";
import { CONTROLS, currentValue, flagOn, planControl } from "./controls";

const vertical = CONTROLS.find((control) => control.name === "vertical")!;

describe("controls", () => {
  it("writes the flow and clears the fixed position together", () => {
    expect(planControl("vertical", "flow-1")?.({})).toEqual({ "113": "1", "126": "0" });
    expect(planControl("vertical", "fix-5")?.({})).toEqual({ "113": "0", "126": "5" });
  });

  it("reads the live value back from the unit's data points", () => {
    expect(currentValue(vertical, { "113": "0", "126": "5" })).toBe("fix-5");
    expect(currentValue(vertical, { "113": "2", "126": "0" })).toBe("flow-2");
    expect(currentValue(vertical, { "113": "0", "126": "0" })).toBeNull();
  });

  it("flips only its own bit in the packed switches", () => {
    expect(planControl("display", "off")?.({ "123": "0018" })).toEqual({ "123": "0010" });
    expect(planControl("softWind", "on")?.({ "123": "0018" })).toEqual({ "123": "8018" });
    expect(flagOn({ "123": "0118" }, 0x0100)).toBe(true);
    expect(flagOn({ "123": "0018" }, 0x0020)).toBe(false);
  });

  it("rejects names and values it doesn't know", () => {
    expect(planControl("vertical", "flow-9")).toBeUndefined();
    expect(planControl("display", "maybe")).toBeUndefined();
    expect(planControl("nope", "on")).toBeUndefined();
  });
});
