import type { StatusResponse } from "@della-climate/server/index";
import type { Settings } from "@della-climate/server/settings";
import { steering, type Steering } from "@della-climate/server/control";
import { MODE_DP } from "@della-climate/server/controls";
import { switchUnit } from "@della-climate/server/units";
import { ActionIcon, Alert, Button, Card, Group, Paper, SegmentedControl, SimpleGrid, Stack, Switch, Text, Tooltip } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveSettings, takeOver } from "./api";
import { formatTemp, timeAgo } from "./format";
import { Stat } from "./Stat";

type Props = { data: StatusResponse };

const STEERING: Record<Steering, { label: string; color: string }> = {
  watching: { label: "Watching only", color: "gray" },
  unreachable: { label: "Can't reach the mini-split", color: "gray" },
  off: { label: "Mini-split is off", color: "gray" },
  "no-sensor": { label: "App in control: no room reading", color: "yellow" },
  fan: { label: "App in control: fan only", color: "cyan" },
  manual: { label: "You're in control", color: "yellow" },
  cooler: { label: "App in control: pushing cooler", color: "blue" },
  warmer: { label: "App in control: pushing warmer", color: "orange" },
  holding: { label: "App in control: at your target", color: "green" },
};

// While steering, say what the unit is doing about the room, not which way the setpoint leans
const roomStatus = (room: number, target: number, deadband: number, mode: string) => {
  const error = room - target;
  if (Math.abs(error) <= deadband) return { label: "App in control: at your target", color: "green" };
  const cold = error < 0;
  const doing =
    mode === "hot"
      ? cold
        ? "heating the room up"
        : "room is warm, heat eased off"
      : mode === "cold"
        ? cold
          ? "room is cool, cooling eased off"
          : "cooling the room down"
        : `room is ${cold ? "below" : "above"} your target`;
  return { label: `App in control: ${doing}`, color: cold ? "orange" : "blue" };
};

const steeringDetail = (state: Steering, offset: number | null, deviceUnit: string) => {
  const degrees = `${Math.abs(offset ?? 0)}°${deviceUnit}`;
  if (state === "cooler") return `The unit's setpoint is ${degrees} below your target.`;
  if (state === "warmer") return `The unit's setpoint is ${degrees} above your target.`;
  if (state === "holding") return "The unit's setpoint is your target.";
  if (state === "manual") return "The setpoint was changed outside the app, so steering stepped back.";
  if (state === "fan") return "Nudging wasn't enough, so the compressor is paused. It goes back once the room drifts past your target.";
  if (state === "no-sensor") return "Sending your plain target until the sensor answers.";
  if (state === "watching") return "The mini-split runs on its own settings.";
  return null;
};

export const NowCard = ({ data }: Props) => {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: saveSettings,
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const take = useMutation({
    mutationFn: takeOver,
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const { settings, status } = data;
  const { unit } = settings;
  const step = unit === "F" ? 1 : 0.5;
  const update = (changes: Partial<Settings>) => save.mutate({ ...settings, ...changes });
  const state = steering({
    enabled: settings.enabled,
    power: status.power,
    room: status.room,
    offset: status.offset,
    parked: status.parked,
    manual: status.manualAt !== null,
  });
  const detail = steeringDetail(state, status.offset, settings.device.unit);
  const nudging = state === "cooler" || state === "warmer" || state === "holding";
  const { label, color } = nudging && status.room !== null ? roomStatus(status.room, settings.target, settings.deadband, String(status.dps?.[MODE_DP])) : STEERING[state];

  return (
    <Card withBorder padding="lg">
      <Stack gap="md">
        {status.errors.map((error) => (
          <Alert key={error} color="yellow">
            {error}
          </Alert>
        ))}
        {save.error && <Alert color="red">{save.error.message}</Alert>}

        <Group justify="space-between" align="flex-end" wrap="wrap">
          <Stack gap={4}>
            <Text size="sm" c="dimmed">
              Room
            </Text>
            <Text fz={56} fw={700} lh={1}>
              {formatTemp(status.room, unit)}
            </Text>
            <Text size="xs" c="dimmed">
              Checked {timeAgo(status.checkedAt).toLowerCase()}
            </Text>
          </Stack>
          <Stack gap={6} align="center">
            <Group gap="xs">
              <Text size="sm" c="dimmed">
                Target
              </Text>
              <SegmentedControl
                size="xs"
                aria-label="Temperature unit"
                data={[
                  { value: "F", label: "°F" },
                  { value: "C", label: "°C" },
                ]}
                value={unit}
                onChange={(value) => save.mutate(switchUnit(settings, value === "C" ? "C" : "F"))}
              />
            </Group>
            <Group gap="sm" wrap="nowrap">
              <ActionIcon variant="default" size="xl" radius="xl" aria-label="Lower the target" onClick={() => update({ target: settings.target - step })}>
                −
              </ActionIcon>
              <Text fz={40} fw={600} miw={120} ta="center" lh={1}>
                {formatTemp(settings.target, unit)}
              </Text>
              <ActionIcon variant="default" size="xl" radius="xl" aria-label="Raise the target" onClick={() => update({ target: settings.target + step })}>
                +
              </ActionIcon>
            </Group>
          </Stack>
        </Group>

        <Paper p="md" radius="md" bg={`var(--mantine-color-${color}-light)`}>
          <Group justify="space-between" wrap="nowrap" align="center">
            <Stack gap={2}>
              <Text fw={600} c={`var(--mantine-color-${color}-light-color)`}>
                {label}
              </Text>
              {detail && (
                <Text size="sm" c="dimmed">
                  {detail}
                </Text>
              )}
            </Stack>
            <Group gap="sm" wrap="nowrap">
              {state === "manual" && (
                <Tooltip
                  label="Steer from the room sensor again: the unit goes straight to your target, and to Cool or Heat, whichever the room needs. If the room is already at the target and the fan-only option is on, it rests on Fan only until the room drifts."
                  multiline
                  w={260}
                  withArrow
                >
                  <Button loading={take.isPending} onClick={() => take.mutate()}>
                    Take over
                  </Button>
                </Tooltip>
              )}
              <Tooltip label="Steer the mini-split from the room sensor. When off, the app only watches and records." multiline w={240} withArrow>
                <Switch size="md" aria-label="Steer the mini-split from the room sensor" checked={settings.enabled} onChange={(event) => update({ enabled: event.currentTarget.checked })} />
              </Tooltip>
            </Group>
          </Group>
        </Paper>

        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <Stat
            label="Unit setpoint"
            hint="The setpoint on the mini-split itself, what the app is asking it for. Steering moves it a few degrees away from your target until the room matches."
            value={formatTemp(status.setpoint, unit)}
          />
          <Stat
            label="Unit reads"
            hint="The temperature at the indoor unit, up near the ceiling. Often warmer than where you sit, which is why the app steers from your room sensor."
            value={formatTemp(status.unitReading, unit)}
          />
          <Stat
            label="Outside"
            hint={
              settings.outdoor.sensorUrl
                ? "From your outdoor sensor."
                : settings.outdoor.place
                  ? `Current weather for ${settings.outdoor.place}, from Open-Meteo.`
                  : "Add your town or zip code in Settings to see it."
            }
            value={formatTemp(status.outdoor, unit)}
          />
          <Stat label="Last change" value={timeAgo(status.lastChangeAt)} />
        </SimpleGrid>
      </Stack>
    </Card>
  );
};
