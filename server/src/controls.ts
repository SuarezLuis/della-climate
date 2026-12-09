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
    name: "gen",
    label: "Power limit (GEN mode)",
    options: single("120", [
      ["off", "Off"],
      ["L1", "Level 1"],
      ["L2", "Level 2"],
      ["L3", "Level 3"],
    ]),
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

// Data point 123 packs on/off settings into one hex string ("0018" = display and beep on), so a switch rewrites only its bit
export const FLAG_DP = "123";
export const FLAGS = [
  { name: "display", label: "Display light", bit: 0x0008 },
  { name: "buzzer", label: "Beep", bit: 0x0010 },
  { name: "health", label: "Health", bit: 0x0020 },
  { name: "antiMildew", label: "Anti-mildew", bit: 0x0100 },
  { name: "softWind", label: "Soft wind", bit: 0x8000 },
];

const flagBits = (dps: Record<string, unknown>) => {
  const raw = dps[FLAG_DP];
  return typeof raw === "string" && /^[0-9a-f]{4}$/i.test(raw) ? Number.parseInt(raw, 16) : null;
};

export const flagOn = (dps: Record<string, unknown>, bit: number) => {
  const bits = flagBits(dps);
  return bits === null ? null : (bits & bit) !== 0;
};

const findOption = (name: string, value: string) =>
  CONTROLS.find((control) => control.name === name)?.options.find((option) => option.value === value);

// What to write for a control, worked out from the unit's live data points; undefined for an unknown control or value
export const planControl = (name: string, value: string) => {
  const option = findOption(name, value);
  if (option) return () => option.dps;
  const flag = FLAGS.find((candidate) => candidate.name === name);
  if (!flag || (value !== "on" && value !== "off")) return undefined;
  return (dps: Record<string, unknown>): Record<string, DataPointValue> => {
    const bits = flagBits(dps);
    if (bits === null) throw new Error(`data point ${FLAG_DP} is not a 4-digit hex value`);
    const next = value === "on" ? bits | flag.bit : bits & ~flag.bit;
    return { [FLAG_DP]: next.toString(16).padStart(4, "0") };
  };
};

export const currentValue = (control: Control, dps: Record<string, unknown>) =>
  control.options.find((option) => Object.entries(option.dps).every(([dp, value]) => dps[dp] === value))?.value ?? null;
