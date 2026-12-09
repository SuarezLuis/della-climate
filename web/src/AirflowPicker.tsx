import type { Control } from "@della-climate/server/controls";
import { Button, Stack, Text, Tooltip } from "@mantine/core";
import { Hint } from "./Hint";

type Props = {
  control: Control;
  value: string | null;
  side: boolean;
  disabled: boolean;
  onPick: (value: string) => void;
};

const ACTIVE = "var(--mantine-color-blue-6)";
const IDLE = "var(--mantine-color-gray-4)";

// Side view for up-down (unit on the wall, airflow fans from level to straight down); front view for left-right
const rays = (side: boolean) =>
  [1, 2, 3, 4, 5].map((position) => {
    const degrees = side ? (position - 1) * 18 : 30 + (position - 1) * 30;
    const radians = (degrees * Math.PI) / 180;
    const [x0, y0, length] = side ? [58, 34, 80] : [100, 30, 74];
    return side
      ? {
          position,
          x0,
          y0,
          x1: x0 + length * Math.cos(radians),
          y1: y0 + length * Math.sin(radians),
        }
      : {
          position,
          x0,
          y0,
          x1: x0 - length * Math.cos(radians),
          y1: y0 + length * Math.sin(radians),
        };
  });

export const AirflowPicker = ({
  control,
  value,
  side,
  disabled,
  onPick,
}: Props) => {
  const current = control.options.find((option) => option.value === value);
  const [from, to] = current?.covers ?? [0, -1];
  const swinging = value?.startsWith("flow-") ?? false;
  const fixes = control.options.filter((option) =>
    option.value.startsWith("fix-"),
  );
  const flows = control.options.filter(
    (option) => !option.value.startsWith("fix-"),
  );

  return (
    <Stack gap="xs" align="center">
      <Text size="sm" fw={500}>
        <Hint label={control.label} hint={control.hint} />
      </Text>
      <svg
        viewBox="0 0 200 130"
        width="100%"
        style={{ maxWidth: 170, opacity: disabled ? 0.5 : 1 }}
        role="group"
        aria-label={control.label}
      >
        {side ? (
          <>
            <rect
              x="0"
              y="0"
              width="6"
              height="130"
              fill="var(--mantine-color-gray-3)"
            />
            <rect
              x="6"
              y="8"
              width="56"
              height="30"
              rx="8"
              fill="var(--mantine-color-gray-1)"
              stroke="var(--mantine-color-gray-5)"
            />
          </>
        ) : (
          <rect
            x="40"
            y="6"
            width="120"
            height="26"
            rx="8"
            fill="var(--mantine-color-gray-1)"
            stroke="var(--mantine-color-gray-5)"
          />
        )}
        {rays(side).map(({ position, x0, y0, x1, y1 }) => {
          const fix = fixes[position - 1];
          const lit = position >= from && position <= to;
          const pick = () => !disabled && fix && onPick(fix.value);
          return (
            <g
              key={position}
              role="button"
              tabIndex={disabled ? -1 : 0}
              aria-label={fix?.label}
              aria-pressed={value === fix?.value}
              style={{
                cursor: disabled ? "default" : "pointer",
                outline: "none",
              }}
              onClick={pick}
              onKeyDown={(event) =>
                (event.key === "Enter" || event.key === " ") && pick()
              }
            >
              <title>{fix?.label}</title>
              <line
                x1={x0}
                y1={y0}
                x2={x1}
                y2={y1}
                stroke="transparent"
                strokeWidth="18"
              />
              <line
                x1={x0}
                y1={y0}
                x2={x1}
                y2={y1}
                stroke={lit ? ACTIVE : IDLE}
                strokeWidth={lit ? 4 : 2}
                strokeLinecap="round"
                strokeDasharray={swinging && lit ? "6 5" : undefined}
              />
              <circle
                cx={x1}
                cy={y1}
                r={lit ? 7 : 5}
                fill={lit ? ACTIVE : IDLE}
              />
            </g>
          );
        })}
      </svg>
      <Text size="xs" c="dimmed">
        {current?.label ?? "Unknown"} · tap a line to aim it
      </Text>
      <Button.Group>
        {flows.map((flow) => (
          <Tooltip
            key={flow.value}
            label={flow.hint}
            multiline
            w={240}
            withArrow
            events={{ hover: true, focus: true, touch: false }}
          >
            <Button
              size="compact-sm"
              variant={value === flow.value ? "filled" : "default"}
              disabled={disabled}
              onClick={() => onPick(flow.value)}
              aria-label={flow.label}
            >
              {flow.short ?? flow.label}
            </Button>
          </Tooltip>
        ))}
      </Button.Group>
    </Stack>
  );
};
