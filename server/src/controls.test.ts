import { describe, expect, it } from "vitest";
import { CONTROLS, currentValue, findOption } from "./controls";

const vertical = CONTROLS.find((control) => control.name === "vertical")!;

describe("controls", () => {
  it("writes the flow and clears the fixed position together", () => {
    expect(findOption("vertical", "flow-1")?.dps).toEqual({ "113": "1", "126": "0" });
    expect(findOption("vertical", "fix-5")?.dps).toEqual({ "113": "0", "126": "5" });
  });

  it("reads the live value back from the unit's data points", () => {
    expect(currentValue(vertical, { "113": "0", "126": "5" })).toBe("fix-5");
    expect(currentValue(vertical, { "113": "2", "126": "0" })).toBe("flow-2");
    expect(currentValue(vertical, { "113": "0", "126": "0" })).toBeNull();
  });

  it("rejects names and values it doesn't know", () => {
    expect(findOption("vertical", "flow-9")).toBeUndefined();
    expect(findOption("nope", "on")).toBeUndefined();
  });
});
