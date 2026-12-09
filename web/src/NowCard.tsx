import type { StatusResponse } from "@della-climate/server/index";
import type { Settings } from "@della-climate/server/settings";
import { steering, type Steering } from "@della-climate/server/control";
import { switchUnit } from "@della-climate/server/units";
import { ActionIcon, Alert, Badge, Button, Card, Divider, Group, SegmentedControl, SimpleGrid, Stack, Switch, Text, Tooltip } from "@mantine/core";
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

const steeringDetail = (state: Steering, offset: number | null, deviceUnit: string) => {
  const degrees = `${Math.abs(offset ?? 0)}°${deviceUnit}`;
  if (state === "cooler") return `Its setpoint is ${degrees} below your target.`;
  if (state === "warmer") return `Its setpoint is ${degrees} above your target.`;
  if (state === "holding") return "Sending your target as is.";
  if (state === "manual") return "The setpoint was changed outside the app, so steering stepped back.";
  if (state === "fan") return "Nudging wasn't enough, so the compressor is paused. It goes back once the room drifts past your target.";
  if (state === "no-sensor") return "Sending your plain target until the sensor answers.";
  if (state === "watching") return "The mini-split runs on its own settings.";
  return null;
};

export const NowCard = ({ data }: Props) => {
  const queryClient = useQueryClient();
  const save = useMutation({ mutationFn: saveSettings, onSuccess: () => queryClient.invalidateQueries() });
  const take = useMutation({ mutationFn: takeOver, onSuccess: () => queryClient.invalidateQueries() });

  const { settings, status } = data;
  const { unit } = settings;
  const step = unit === "F" ? 1 : 0.5;
  const update = (changes: Partial<Settings>) => save.mutate({ ...settings, ...changes });
  const power = status.power === null ? "Unknown" : status.power ? "On" : "Off";
  const state = steering({ enabled: settings.enabled, power: status.power, room: status.room, offset: status.offset, parked: status.parked, manual: status.manualAt !== null });
  const detail = steeringDetail(state, status.offset, settings.device.unit);

  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" align="flex-start">
        <Stack gap={4}>
          <Text size="sm" c="dimmed">
            Room
          </Text>
          <Text fz={48} fw={700} lh={1}>
            {formatTemp(status.room, unit)}
          </Text>
          <Text size="xs" c="dimmed">
            Checked {timeAgo(status.checkedAt).toLowerCase()}
          </Text>
        </Stack>
        <Stack gap={4} align="center">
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
          <Group gap="xs">
            <ActionIcon variant="default" size="lg" aria-label="Lower the target" onClick={() => update({ target: settings.target - step })}>
              −
            </ActionIcon>
            <Text fz={32} fw={600} miw={110} ta="center">
              {formatTemp(settings.target, unit)}
            </Text>
            <ActionIcon variant="default" size="lg" aria-label="Raise the target" onClick={() => update({ target: settings.target + step })}>
              +
            </ActionIcon>
          </Group>
        </Stack>
      </Group>

      <Divider my="md" />

      <SimpleGrid cols={{ base: 2, sm: 4 }}>
        <Stat label="Mini-split" value={power} />
        <Stat label="Its setpoint" hint="The temperature the app is asking the unit for. Steering moves it a few degrees away from your target until the room matches." value={formatTemp(status.setpoint, unit)} />
        <Stat label="It reads" hint="The temperature at the indoor unit, up near the ceiling. Often warmer than where you sit, which is why the app steers from your room sensor." value={formatTemp(status.unitReading, unit)} />
        <Stat label="Last change" value={timeAgo(status.lastChangeAt)} />
      </SimpleGrid>

      <Group mt="lg" gap="sm">
        <Badge size="lg" variant="light" color={STEERING[state].color}>
          {STEERING[state].label}
        </Badge>
        {detail && (
          <Text size="sm" c="dimmed">
            {detail}
          </Text>
        )}
        {state === "manual" && (
          <Tooltip
            label="Steer from the room sensor again: the unit goes straight to your target, and to Cool or Heat, whichever the room needs. If the room is already at the target and the fan-only option is on, it rests on Fan only until the room drifts."
            multiline
            w={260}
            withArrow
          >
            <Button size="xs" loading={take.isPending} onClick={() => take.mutate()}>
              Take over
            </Button>
          </Tooltip>
        )}
      </Group>

      <Switch
        mt="md"
        checked={settings.enabled}
        onChange={(event) => update({ enabled: event.currentTarget.checked })}
        label="Steer the mini-split from the room sensor"
        description="When off, the app only watches and records."
      />

      {save.error && (
        <Alert color="red" mt="md">
          {save.error.message}
        </Alert>
      )}
      {status.errors.map((error) => (
        <Alert key={error} color="yellow" mt="md">
          {error}
        </Alert>
      ))}
    </Card>
  );
};
