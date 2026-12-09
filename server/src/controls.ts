// The Della's own data points, mapped by toggling the real unit and watching what changed (2026-12-09).
// Each option lists every data point it writes; the live value is the first option the unit's data points all match.
// ponytail: fixed to the Della; move into Settings if another unit needs different numbers
export type DataPointValue = string | number | boolean;
// covers: for airflow, the fixed positions (1-5) the option points at or sweeps across
// hint: a short explanation shown in a tooltip
// short: a compact label for buttons
export type Option = { value: string; label: string; short?: string; dps: Record<string, DataPointValue>; covers?: [number, number]; hint?: string };
// more: writable on this unit type but has no button in Smart Life, so it may do nothing on this model
export type Control = { name: string; label: string; options: Option[]; more?: true; hint?: string };

export const MODE_DP = "4";

const single = (dp: string, choices: Array<[string, string]>): Option[] => choices.map(([value, label]) => ({ value, label, dps: { [dp]: value } }));

// Picking a flow clears the fixed position and the reverse, so each direction is one list
const direction = (flowDp: string, fixDp: string, flows: Array<[string, string, number, number, string]>, fixes: string[], unitDecides: string): Option[] => [
  ...flows.map(([label, short, from, to, hint], i) => ({ value: `flow-${i + 1}`, label, short, hint, dps: { [flowDp]: String(i + 1), [fixDp]: "0" }, covers: [from, to] as [number, number] })),
  ...fixes.map((label, i) => ({ value: `fix-${i + 1}`, label, dps: { [flowDp]: "0", [fixDp]: String(i + 1) }, covers: [i + 1, i + 1] as [number, number] })),
  {
    value: "auto",
    label: "Unit decides",
    short: "Unit",
    hint: unitDecides,
    dps: { [flowDp]: "0", [fixDp]: "0" },
  },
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
    hint: "Dry removes moisture with gentle cooling. Fan only moves air without cooling or heating. Auto picks cooling or heating on its own and may change the setpoint, which the app counts as a manual change.",
    options: single(MODE_DP, [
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
    hint: "Quiet is the lowest speed and Turbo the strongest. Auto lets the unit choose.",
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
    hint: "Tap a line to hold the vanes at that angle, or pick a sweep to have them move back and forth.",
    options: direction(
      "113",
      "126",
      [
        ["Full sweep", "Full", 1, 5, "The vanes sweep the whole range, from level to straight down. Smart Life calls this Up-Down Flow."],
        ["Sweep upper", "Upper", 1, 3, "The vanes sweep only the upper half, keeping the air toward the ceiling. Smart Life calls this Up Flow."],
        ["Sweep lower", "Lower", 3, 5, "The vanes sweep only the lower half, sending the air toward the floor. Smart Life calls this Down Flow."],
      ],
      ["Fixed top", "Fixed upper", "Fixed middle", "Fixed lower", "Fixed bottom"],
      "No sweep and no fixed position, so the unit moves the vanes itself. It can change the angle when the mode changes or another command arrives. To keep a set angle, tap a line instead.",
    ),
  },
  {
    name: "horizontal",
    label: "Left-right airflow",
    hint: "Tap a line to hold the vanes at that angle, or pick a sweep to have them move back and forth.",
    options: direction(
      "114",
      "127",
      [
        ["Full sweep", "Full", 1, 5, "The vanes sweep the whole width, left to right."],
        ["Sweep left", "Left", 1, 3, "The vanes sweep only the left side."],
        ["Sweep center", "Center", 2, 4, "The vanes sweep only the middle."],
        ["Sweep right", "Right", 3, 5, "The vanes sweep only the right side."],
      ],
      ["Fixed left", "Fixed left of center", "Fixed center", "Fixed right of center", "Fixed right"],
      "No sweep and no fixed position, so the vanes stay where they were last set, whatever the mode. Changing the mode can reset the vanes to this.",
    ),
  },
  {
    name: "gen",
    label: "Power limit (GEN mode)",
    hint: "Caps how much power the unit draws, for running on a generator or a weak circuit. Levels 1 to 3 set the cap; leave it off normally.",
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
    hint: "Eases the temperature gradually overnight for comfort and quiet. Standard, Older adult and Child use different curves.",
    options: single("105", [
      ["off", "Off"],
      ["normal", "Standard"],
      ["old", "Older adult"],
      ["child", "Child"],
    ]),
  },
  {
    name: "unitDisplay",
    label: "Unit shows",
    hint: "Which unit the indoor display uses. Steering is only tested with °F.",
    more: true,
    options: single("19", [
      ["f", "°F"],
      ["c", "°C"],
    ]),
  },
  {
    name: "comfortWind",
    label: "Hot wind / cool-feel wind",
    hint: "Tuya's name for a comfort airflow mode. What it does on this model is unknown.",
    more: true,
    options: [
      { value: "on", label: "On", dps: { "132": true } },
      { value: "off", label: "Off", dps: { "132": false } },
    ],
  },
  {
    name: "eco",
    label: "Eco (savings) mode",
    hint: "Saves energy by holding the eco fixed temperature below. May do nothing on this model.",
    more: true,
    options: single("119", [
      ["0", "Off"],
      ["1", "Level 1"],
      ["2", "Level 2"],
      ["3", "Level 3"],
    ]),
  },
  {
    name: "ecoTemp",
    label: "Eco fixed temperature",
    hint: "The temperature eco mode holds.",
    more: true,
    options: [26, 27, 28, 29, 30, 31].map((c) => ({ value: String(c), label: `${c}°C / ${Math.round(c * 1.8 + 32)}°F`, dps: { "130": c } })),
  },
  {
    name: "powerLevel",
    label: "Power level",
    hint: "A power setting the unit accepts but Smart Life never shows. What it does on this model is unknown.",
    more: true,
    options: single("129", [
      ["1", "1"],
      ["2", "2"],
      ["3", "3"],
      ["4", "4"],
      ["5", "5"],
    ]),
  },
  {
    name: "freshAir",
    label: "Fresh-air intake",
    hint: "Only for models with a fresh-air module, which pulls in outside air.",
    more: true,
    options: single("102", [
      ["off", "Off"],
      ["auto", "Auto"],
      ["low", "Low"],
      ["mid", "Medium"],
      ["strong", "Strong"],
    ]),
  },
];

// Data point 123 packs on/off settings into one hex string ("0018" = display and beep on), so a switch rewrites only its bit
export const FLAG_DP = "123";
// modes: the unit ignores turning these on in any other mode (checked on the owner's unit)
export type Flag = { name: string; label: string; bit: number; hint: string; modes?: string[] };
export const FLAGS: Flag[] = [
  { name: "display", label: "Display light", bit: 0x0008, hint: "The temperature display on the indoor unit." },
  { name: "buzzer", label: "Beep", bit: 0x0010, hint: "Whether the unit beeps when it gets a command." },
  { name: "health", label: "Health", bit: 0x0020, hint: "The unit's air-cleaning (ionizer) feature, if it has one." },
  { name: "antiMildew", label: "Anti-mildew", bit: 0x0100, hint: "After the unit turns off, the fan keeps running for a while to dry the coil so mold doesn't grow. Cool and Dry only.", modes: ["cold", "wet"] },
  { name: "softWind", label: "Soft wind", bit: 0x8000, hint: "Gentler airflow that avoids blowing straight at you. Cool only.", modes: ["cold"] },
];

const flagBits = (dps: Record<string, unknown>) => {
  const raw = dps[FLAG_DP];
  return typeof raw === "string" && /^[0-9a-f]{4}$/i.test(raw) ? Number.parseInt(raw, 16) : null;
};

export const flagOn = (dps: Record<string, unknown>, bit: number) => {
  const bits = flagBits(dps);
  return bits === null ? null : (bits & bit) !== 0;
};

// Whether the unit takes this flag in its current mode
export const flagAllowed = (dps: Record<string, unknown>, flag: Flag) => !flag.modes || flag.modes.includes(String(dps[MODE_DP]));

export const modeLabel = (mode: string) => CONTROLS.find((control) => control.name === "mode")?.options.find((option) => option.value === mode)?.label ?? mode;

const hex = (bits: number) => bits.toString(16).padStart(4, "0");

// The unit clears some flags whenever its mode changes. After a change, put back the remembered ones the new mode takes;
// otherwise learn what's set now, so a switch flipped in Smart Life is remembered too
export const keepFlags = (dps: Record<string, unknown>, wanted: Record<string, boolean>, modeChanged: boolean) => {
  const bits = flagBits(dps);
  if (bits === null) return { wanted, write: null };
  const allowed = FLAGS.filter((flag) => flagAllowed(dps, flag));
  if (!modeChanged) return { wanted: { ...wanted, ...Object.fromEntries(allowed.map((flag) => [flag.name, (bits & flag.bit) !== 0])) }, write: null };
  const next = allowed.reduce((acc, flag) => (wanted[flag.name] === undefined ? acc : wanted[flag.name] ? acc | flag.bit : acc & ~flag.bit), bits);
  return { wanted, write: next === bits ? null : { [FLAG_DP]: hex(next) } };
};

const findOption = (name: string, value: string) => CONTROLS.find((control) => control.name === name)?.options.find((option) => option.value === value);

// What to write for a control, worked out from the unit's live data points; undefined for an unknown control or value.
// A flag the current mode doesn't take writes nothing (the unit ignores it); the app remembers it for later instead
export const planControl = (name: string, value: string) => {
  const option = findOption(name, value);
  if (option) return () => option.dps;
  const flag = FLAGS.find((candidate) => candidate.name === name);
  if (!flag || (value !== "on" && value !== "off")) return undefined;
  return (dps: Record<string, unknown>): Record<string, DataPointValue> => {
    const bits = flagBits(dps);
    if (bits === null) throw new Error(`data point ${FLAG_DP} is not a 4-digit hex value`);
    if (!flagAllowed(dps, flag)) return {};
    return { [FLAG_DP]: hex(value === "on" ? bits | flag.bit : bits & ~flag.bit) };
  };
};

export const currentValue = (control: Control, dps: Record<string, unknown>) => control.options.find((option) => Object.entries(option.dps).every(([dp, value]) => dps[dp] === value))?.value ?? null;

// Fault bitmaps: bit n set means the nth code in Tuya's model for this unit
const FAULT_CODES: Record<string, string[]> = {
  "20": ["E0", "E1", "E2", "E3", "E4", "E5", "E6", "E7", "E8", "E9", "EA", "Eb", "EC", "EE", "EF", "EP", "EU", "EH", "EJ", "En", "Ey", "F9", "FA", "H1", "H2", "bd", "PA", "b5", "d4"],
  "122": ["P6", "P7", "P8", "P9", "PA", "F0", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "Fb", "FC", "FE", "FF", "FH", "FP", "FU", "Fj", "Fn", "Fy", "bf", "bc", "bj"],
};

export const faults = (dps: Record<string, unknown>) =>
  Object.entries(FAULT_CODES).flatMap(([dp, codes]) => {
    const bits = dps[dp];
    return typeof bits === "number" ? codes.filter((_, i) => Math.floor(bits / 2 ** i) % 2 === 1) : [];
  });

// Read-only states worth showing; true means the warning applies
export const STATUS = [
  { dp: "131", label: "Filter", on: "Needs cleaning", off: "OK", hint: "The unit says when its filter needs cleaning." },
  { dp: "103", label: "Fresh-air filter", on: "Clogged", off: "OK", hint: "Only for models with a fresh-air module." },
  { dp: "112", label: "Unit's own schedule", on: "On", off: "Off", hint: "A timer set on the unit itself, such as Reservation in Smart Life. Separate from this app's Schedule." },
];

// Every data point in Tuya's model for this unit, for the raw table
export const DP_NAMES: Record<string, string> = {
  "1": "Power",
  "2": "Setpoint °C (tenths)",
  "3": "Unit temperature °C",
  "4": "Mode",
  "5": "Fan speed",
  "18": "Humidity % (no sensor on this model)",
  "19": "Display unit",
  "20": "Faults (E codes)",
  "23": "Unit temperature °F",
  "24": "Setpoint °F (tenths)",
  "101": "PM2.5 (no sensor on this model)",
  "102": "Fresh-air intake",
  "103": "Fresh-air filter clogged",
  "104": "Serial and software version",
  "105": "Sleep",
  "106": "Setpoint upper limit °C (tenths)",
  "107": "Setpoint upper limit °F (tenths)",
  "108": "Setpoint lower limit °C (tenths)",
  "109": "Setpoint lower limit °F (tenths)",
  "110": "Feature flags",
  "111": "Unit's own schedule data",
  "112": "Unit's own schedule on",
  "113": "Up-down swing",
  "114": "Left-right swing",
  "115": "Energy used (whole part)",
  "116": "Energy used (fractional part)",
  "119": "Eco (savings) mode",
  "120": "Power limit (GEN mode)",
  "122": "Faults (P/F codes)",
  "123": "Packed switches (display, beep, health, anti-mildew, soft wind)",
  "125": "Air quality",
  "126": "Up-down fixed position",
  "127": "Left-right fixed position",
  "128": "Model style",
  "129": "Power level",
  "130": "Eco fixed temperature °C",
  "131": "Filter needs cleaning",
  "132": "Hot wind / cool-feel wind",
  "133": "Swing summary (1 left-right, 2 up-down)",
  "134": "Run state and time",
  "135": "Run count",
};
