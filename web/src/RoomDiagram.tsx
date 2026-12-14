import { CONTROLS, currentValue, modeLabel } from "@della-climate/server/controls";
import type { Unit } from "@della-climate/server/units";
import { airColor } from "./AirflowPicker";
import { formatTemp, timeAgo } from "./format";

type Props = {
  unit: Unit;
  room: number | null;
  outdoor: number | null;
  outdoorSource: string;
  setpoint: number | null;
  unitReading: number | null;
  mode: string;
  power: boolean | null;
  checkedAt: number | null;
  dps: Record<string, unknown> | null;
};

const LEFT_RIGHT = CONTROLS.find((control) => control.name === "horizontal");

const TEXT = "var(--mantine-color-text)";
const DIMMED = "var(--mantine-color-dimmed)";
const LINE = "var(--mantine-color-default-border)";

// Where each reading comes from, drawn where it is: the weather outside the wall, the room sensor low in the room,
// the mini-split up on the wall blowing the color of its air
export const RoomDiagram = ({ unit, room, outdoor, outdoorSource, setpoint, unitReading, mode, power, checkedAt, dps }: Props) => {
  const running = power === true;
  const air = airColor(mode);
  // Seen from the front, the lines follow the left-right airflow: lit where the vanes point, dashed while they sweep
  const leftRight = LEFT_RIGHT && dps ? currentValue(LEFT_RIGHT, dps) : null;
  const [from, to] = LEFT_RIGHT?.options.find((option) => option.value === leftRight)?.covers ?? [1, 5];
  const sweeping = leftRight?.startsWith("flow-") ?? false;
  // Heat flows from warm to cold through the wall; the arrow says which way and how big the difference is
  const gap = room !== null && outdoor !== null ? room - outdoor : null;
  const flow = gap === null || Math.abs(gap) < 1 ? null : gap > 0 ? "out" : "in";

  return (
    <svg viewBox="0 0 640 230" width="100%" role="img" aria-label={`Room ${formatTemp(room, unit)}, outside ${formatTemp(outdoor, unit)}, mini-split ${running ? modeLabel(mode) : "off"}`}>
      <rect x="0" y="0" width="150" height="230" rx="10" fill="var(--mantine-color-default-hover)" />
      <text x="20" y="38" fontSize="15" fill={DIMMED}>
        Outside
      </text>
      <text x="20" y="80" fontSize="32" fontWeight="700" fill={TEXT}>
        {formatTemp(outdoor, unit)}
      </text>
      <text x="20" y="102" fontSize="13" fill={DIMMED}>
        <title>{outdoorSource}</title>
        {outdoor === null ? "Set up in Settings" : outdoorSource.startsWith("From your") ? "Outdoor sensor" : "Weather"}
      </text>

      <rect x="150" y="0" width="12" height="230" fill={LINE} />
      {flow && (
        <g>
          <title>{flow === "out" ? "Warmer inside than out: the room loses heat through the walls." : "Warmer outside than in: the room gains heat through the walls."}</title>
          <line x1={flow === "out" ? 226 : 120} y1="163" x2={flow === "out" ? 120 : 226} y2="163" stroke={DIMMED} strokeWidth="2" markerEnd="url(#arrow)" />
          <text x="20" y="186" fontSize="13" fill={DIMMED}>
            {flow === "out" ? "Losing heat" : "Gaining heat"}
          </text>
        </g>
      )}
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={DIMMED} />
        </marker>
      </defs>
      <line x1="162" y1="228" x2="640" y2="228" stroke={LINE} strokeWidth="3" />

      <g>
        <title>The mini-split reads the air up near the ceiling, often warmer than where you sit.</title>
        <rect x="450" y="16" width="170" height="38" rx="10" fill="var(--mantine-color-gray-1)" stroke="var(--mantine-color-gray-5)" />
        {running &&
          [1, 2, 3, 4, 5].map((position) => {
            const lit = position >= from && position <= to;
            return (
              <line
                key={position}
                x1="535"
                y1="56"
                x2={535 + (position - 3) * 40}
                y2="130"
                stroke={lit ? air : LINE}
                strokeWidth={lit ? 3 : 1.5}
                strokeLinecap="round"
                strokeDasharray={sweeping && lit ? "6 6" : undefined}
              />
            );
          })}
        <text x="436" y="30" fontSize="13" textAnchor="end" fill={DIMMED}>
          Mini-split
        </text>
        <text x="436" y="50" fontSize="16" fontWeight="600" textAnchor="end" fill={running ? air : DIMMED}>
          {power === null ? "Not reachable" : running ? `${modeLabel(mode)} · set ${formatTemp(setpoint, unit)}` : "Off"}
        </text>
        <text x="436" y="68" fontSize="13" textAnchor="end" fill={DIMMED}>
          reads {formatTemp(unitReading, unit)}
        </text>
      </g>

      <g>
        <title>Your room sensor, where you sit. This is the temperature the app steers by.</title>
        <rect x="232" y="148" width="20" height="30" rx="4" fill="var(--mantine-color-gray-6)" />
        <circle cx="242" cy="157" r="3" fill="var(--mantine-color-green-5)" />
        <text x="268" y="132" fontSize="15" fill={DIMMED}>
          Room
        </text>
        <text x="268" y="180" fontSize="48" fontWeight="700" fill={TEXT}>
          {formatTemp(room, unit)}
        </text>
        <text x="268" y="204" fontSize="13" fill={DIMMED}>
          Room sensor · checked {timeAgo(checkedAt).toLowerCase()}
        </text>
      </g>
    </svg>
  );
};
