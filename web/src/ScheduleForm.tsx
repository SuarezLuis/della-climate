import { DAYS, type ScheduleEntry } from "@della-climate/server/schedule";
import type { PublicSettings } from "@della-climate/server/settings";
import {
  ActionIcon,
  Alert,
  Button,
  Chip,
  Group,
  NumberInput,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { saveSettings } from "./api";

type Props = { settings: PublicSettings; onSaved: () => void };

// Monday first, as most people read a week
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const POWER = [
  { value: "", label: "Leave power as is" },
  { value: "on", label: "Turn on" },
  { value: "off", label: "Turn off" },
];

export const ScheduleForm = ({ settings, onSaved }: Props) => {
  const [entries, setEntries] = useState<ScheduleEntry[]>(settings.schedule);
  const queryClient = useQueryClient();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const save = useMutation({
    mutationFn: () =>
      saveSettings({
        ...settings,
        timezone,
        schedule: [...entries].sort((a, b) => a.time.localeCompare(b.time)),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      onSaved();
    },
  });
  const update = (index: number, changes: Partial<ScheduleEntry>) =>
    setEntries((current) =>
      current.map((entry, i) =>
        i === index ? { ...entry, ...changes } : entry,
      ),
    );
  const add = () =>
    setEntries((current) => [
      ...current,
      {
        time: "07:00",
        days: [1, 2, 3, 4, 5],
        target: settings.target,
        power: null,
      },
    ]);

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        Each entry runs at its time on the days you pick: it sets the target,
        turns the unit on or off, or both. Times are in {timezone}.
      </Text>
      {entries.length === 0 && <Text c="dimmed">No entries yet.</Text>}
      {entries.map((entry, index) => (
        <Paper key={index} withBorder p="sm">
          <Stack gap="xs">
            <Group align="flex-end" gap="sm">
              <TextInput
                type="time"
                label="Time"
                w={120}
                value={entry.time}
                onChange={(event) =>
                  update(index, { time: event.currentTarget.value })
                }
              />
              <NumberInput
                label={`Target (°${settings.unit})`}
                placeholder="Leave as is"
                w={130}
                step={settings.unit === "F" ? 1 : 0.5}
                decimalScale={1}
                value={entry.target ?? ""}
                onChange={(value) =>
                  update(index, {
                    target: typeof value === "number" ? value : null,
                  })
                }
              />
              <Select
                label="Power"
                w={170}
                data={POWER}
                allowDeselect={false}
                value={entry.power ?? ""}
                onChange={(value) =>
                  update(index, {
                    power: value === "on" || value === "off" ? value : null,
                  })
                }
              />
              <ActionIcon
                variant="subtle"
                color="red"
                size="lg"
                aria-label="Remove this entry"
                onClick={() =>
                  setEntries((current) => current.filter((_, i) => i !== index))
                }
              >
                ✕
              </ActionIcon>
            </Group>
            <Chip.Group
              multiple
              value={entry.days.map(String)}
              onChange={(days) => update(index, { days: days.map(Number) })}
            >
              <Group gap={6}>
                {WEEK.map((day) => (
                  <Chip key={day} value={String(day)} size="xs">
                    {DAYS[day]}
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
          </Stack>
        </Paper>
      ))}
      {save.error && <Alert color="red">{save.error.message}</Alert>}
      <Group justify="space-between">
        <Button variant="default" onClick={add}>
          Add entry
        </Button>
        <Button loading={save.isPending} onClick={() => save.mutate()}>
          Save schedule
        </Button>
      </Group>
    </Stack>
  );
};
