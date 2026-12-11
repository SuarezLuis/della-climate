import { CONTROLS, currentValue, DP_NAMES, availableIn, FLAGS, flagOn, faults, MODE_DP, modeLabel, modesLabel, type Control, type Flag } from "@della-climate/server/controls";
import type { DataPoints } from "@della-climate/server/della";
import { Accordion, Alert, Button, Card, Chip, Group, SegmentedControl, Select, SimpleGrid, Slider, Stack, Table, Text, Tooltip } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AirflowPicker } from "./AirflowPicker";
import { Hint } from "./Hint";
import { setControl } from "./api";

type Props = { dps: DataPoints | null; flags: Record<string, boolean> };

// A switch the current mode doesn't take still shows what the app remembers for when the mode changes
const flagHint = (flag: Flag, dps: DataPoints | null, remembered: boolean) => {
  if (!dps || availableIn(dps, flag)) return flag.hint;
  const modes = modesLabel(flag);
  return `${flag.hint} Not available in ${modeLabel(String(dps[MODE_DP]))}. ${remembered ? `Turns on when you switch to ${modes}.` : `Tap to have it turn on when you switch to ${modes}.`}`;
};

const control = (name: string) => {
  const found = CONTROLS.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`No control named ${name}`);
  return found;
};

const MODE = control("mode");
const FAN = control("fan");
const SPEEDS = FAN.options.filter((option) => option.value !== "auto");
const AIRFLOW = ["vertical", "horizontal"];
const MAIN = ["power", "mode", "fan", ...AIRFLOW];
const RARE = CONTROLS.filter((candidate) => !MAIN.includes(candidate.name) && !candidate.more);
const MORE = CONTROLS.filter((candidate) => candidate.more);

// Auto as a chip, the speeds from Quiet to Turbo on a slider; the slider keeps its own value while dragging
const FanSpeed = ({ value, disabled, onPick }: { value: string | null; disabled: boolean; onPick: (value: string) => void }) => {
  const index = SPEEDS.findIndex((option) => option.value === value);
  const [dragging, setDragging] = useState<number | null>(null);
  const shown = dragging ?? Math.max(index, 0);
  const auto = value === "auto";

  return (
    <Stack gap={6}>
      <Group justify="space-between">
        <Text size="sm" fw={500}>
          <Hint label="Fan speed" hint={FAN.hint} />
        </Text>
        <Text size="sm" c="dimmed">
          {auto ? "Auto" : (SPEEDS[shown]?.label ?? "Unknown")}
        </Text>
      </Group>
      <Group gap="md" wrap="nowrap">
        <Chip size="sm" checked={auto} disabled={disabled} onChange={() => onPick("auto")}>
          Auto
        </Chip>
        <Slider
          flex={1}
          min={0}
          max={SPEEDS.length - 1}
          step={1}
          value={shown}
          color={auto ? "gray" : "blue"}
          disabled={disabled}
          label={(position) => SPEEDS[position]?.label}
          marks={[
            { value: 0, label: "Quiet" },
            { value: SPEEDS.length - 1, label: "Turbo" },
          ]}
          onChange={setDragging}
          onChangeEnd={(position) => {
            setDragging(null);
            const speed = SPEEDS[position];
            if (speed) onPick(speed.value);
          }}
          mb="md"
          mr="md"
        />
      </Group>
    </Stack>
  );
};

export const ControlsCard = ({ dps, flags }: Props) => {
  const queryClient = useQueryClient();
  const set = useMutation({
    mutationFn: ({ name, value }: { name: string; value: string }) => setControl(name, value),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const disabled = !dps || set.isPending;
  const valueOf = (item: Control) => (dps ? currentValue(item, dps) : null);
  const pick = (name: string) => (value: string) => set.mutate({ name, value });
  const power = valueOf(control("power"));
  const codes = dps ? faults(dps) : [];

  const selects = (items: Control[]) =>
    items.map((item) => (
      <Select
        key={item.name}
        label={<Hint label={item.label} hint={item.hint} />}
        description={dps && !availableIn(dps, item) ? `Only in ${modesLabel(item)}` : undefined}
        data={item.options.map(({ value, label }) => ({ value, label }))}
        value={valueOf(item)}
        placeholder={dps ? "Unknown" : "Not connected"}
        disabled={disabled || (dps !== null && !availableIn(dps, item))}
        allowDeselect={false}
        onChange={(value) => value && pick(item.name)(value)}
      />
    ));

  return (
    <Card withBorder padding="lg">
      <Stack gap="lg">
        <Group justify="space-between">
          <Text fw={600} size="lg">
            Mini-split
          </Text>
          <Button
            variant={power === "on" ? "filled" : "default"}
            color={power === "on" ? "green" : undefined}
            disabled={disabled || power === null}
            onClick={() => pick("power")(power === "on" ? "off" : "on")}
            aria-label={power === "on" ? "Turn the mini-split off" : "Turn the mini-split on"}
          >
            ⏻ {power === null ? "Unknown" : power === "on" ? "On" : "Off"}
          </Button>
        </Group>

        {!dps && <Alert color="gray">Not connected to the mini-split yet. Check the IP, ID and key in Settings.</Alert>}
        {codes.length > 0 && (
          <Alert color="red" title="The unit reports a fault">
            {codes.join(", ")}: look the code up in the unit's manual.
          </Alert>
        )}
        {dps?.["131"] === true && <Alert color="yellow">The unit says its filter needs cleaning.</Alert>}
        {dps?.["112"] === true && <Alert color="gray">A timer is set on the unit itself (Reservation in Smart Life). It runs separately from this app's Schedule.</Alert>}

        <Stack gap={6}>
          <Text size="sm" fw={500}>
            <Hint label="Mode" hint={MODE.hint} />
          </Text>
          <SegmentedControl
            fullWidth
            disabled={disabled}
            value={valueOf(MODE) ?? ""}
            data={MODE.options.map(({ value, label }) => ({
              value,
              label: label === "Fan only" ? "Fan" : label,
            }))}
            onChange={pick("mode")}
          />
        </Stack>

        <FanSpeed value={valueOf(FAN)} disabled={disabled || (dps !== null && !availableIn(dps, FAN))} onPick={pick("fan")} />

        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          {AIRFLOW.map((name) => (
            <AirflowPicker key={name} control={control(name)} side={name === "vertical"} value={valueOf(control(name))} disabled={disabled} mode={String(dps?.[MODE_DP])} onPick={pick(name)} />
          ))}
        </SimpleGrid>

        <Stack gap={6}>
          <Text size="sm" fw={500}>
            Features
          </Text>
          <Group gap="xs">
            {FLAGS.map((flag) => {
              const allowed = !dps || availableIn(dps, flag);
              const on = dps && allowed ? flagOn(dps, flag.bit) === true : flags[flag.name] === true;
              return (
                <Tooltip key={flag.name} label={flagHint(flag, dps, on)} multiline w={240} withArrow events={{ hover: true, focus: true, touch: false }}>
                  <Chip
                    size="sm"
                    variant={allowed ? "filled" : "light"}
                    checked={on}
                    disabled={disabled || (dps !== null && flagOn(dps, flag.bit) === null)}
                    onChange={(checked) => pick(flag.name)(checked ? "on" : "off")}
                  >
                    {flag.label}
                  </Chip>
                </Tooltip>
              );
            })}
          </Group>
        </Stack>

        <Accordion variant="contained">
          <Accordion.Item value="more">
            <Accordion.Control>More settings</Accordion.Control>
            <Accordion.Panel>
              <SimpleGrid cols={{ base: 1, sm: 2 }}>{selects(RARE)}</SimpleGrid>
              <Text size="sm" c="dimmed" mt="lg" mb="sm">
                The unit accepts these, but Smart Life has no button for them. Some may do nothing on this model.
              </Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }}>{selects(MORE)}</SimpleGrid>
            </Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item value="raw">
            <Accordion.Control>All data points</Accordion.Control>
            <Accordion.Panel>
              <Table striped>
                <Table.Tbody>
                  {Object.entries(dps ?? {})
                    .sort(([a], [b]) => Number(a) - Number(b))
                    .map(([dp, value]) => (
                      <Table.Tr key={dp}>
                        <Table.Td>{dp}</Table.Td>
                        <Table.Td>{DP_NAMES[dp] ?? "Unknown"}</Table.Td>
                        <Table.Td ff="monospace">{JSON.stringify(value)}</Table.Td>
                      </Table.Tr>
                    ))}
                </Table.Tbody>
              </Table>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>

        {set.error && <Alert color="red">{set.error.message}</Alert>}
      </Stack>
    </Card>
  );
};
