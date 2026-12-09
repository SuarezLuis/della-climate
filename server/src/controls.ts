// The Della's own data points, mapped by toggling the real unit and watching what changed (2026-12-09).
// Each option lists every data point it writes; the live value is the first option the unit's data points all match.
// ponytail: fixed to the Della; move into Settings if another unit needs different numbers
export type DataPointValue = string | boolean;
export type Option = { value: string; label: string; dps: Record<string, DataPointValue> };
export type Control = { name: string; label: string; options: Option[] };

const single = (dp: string, choices: Array<[string, string]>): Option[] =>
  choices.map(([value, label]) => ({ value, label, dps: { [dp]: value } }));

// Picking a flow clears the fixed position and the reverse, so each direction is one list
const direction = (flowDp: string, fixDp: string, flows: string[], fixes: string[]): Option[] => [
  ...flows.map((label, i) => ({ value: `flow-${i + 1}`, label, dps: { [flowDp]: String(i + 1), [fixDp]: "0" } })),
  ...fixes.map((label, i) => ({ value: `fix-${i + 1}`, label, dps: { [flowDp]: "0", [fixDp]: String(i + 1) } })),
];

export const CONTROLS: Control[] = [
  {
    name: "power",
    label: "Power",
    options: [
      { value: "on", label: "On", dps: { "1": true } },
      { value: "off", label: "Off", dps: { "1": false } },
    ],
  },
  {
    name: "mode",
    label: "Mode",
    options: single("4", [
      ["cold", "Cool"],
      ["hot", "Heat"],
      ["wet", "Dry"],
      ["wind", "Fan only"],
      ["auto", "Auto"],
    ]),
  },
  {
    name: "fan",
    label: "Fan speed",
    options: single("5", [
      ["auto", "Auto"],
      ["mute", "Quiet"],
      ["low", "Low"],
      ["mid_low", "Medium low"],
      ["mid", "Medium"],
      ["mid_high", "Medium high"],
      ["high", "High"],
      ["strong", "Turbo"],
    ]),
  },
  {
    name: "vertical",
    label: "Up-down airflow",
    options: direction(
      "113",
      "126",
      ["Swing up and down", "Swing high", "Swing low"],
      ["Fixed top", "Fixed upper", "Fixed middle", "Fixed lower", "Fixed bottom"],
    ),
  },
  {
    name: "horizontal",
    label: "Left-right airflow",
    options: direction(
      "114",
      "127",
      ["Swing left and right", "Swing left", "Swing middle", "Swing right"],
      ["Fixed left", "Fixed left of center", "Fixed center", "Fixed right of center", "Fixed right"],
    ),
  },
  {
    name: "sleep",
    label: "Sleep",
    options: single("105", [
      ["off", "Off"],
      ["normal", "Standard"],
      ["old", "Older adult"],
      ["child", "Child"],
    ]),
  },
];

export const findOption = (name: string, value: string) =>
  CONTROLS.find((control) => control.name === name)?.options.find((option) => option.value === value);

export const currentValue = (control: Control, dps: Record<string, unknown>) =>
  control.options.find((option) => Object.entries(option.dps).every(([dp, value]) => dps[dp] === value))?.value ?? null;
