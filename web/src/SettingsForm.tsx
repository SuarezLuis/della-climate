import type { PublicSettings, Settings } from "@della-climate/server/settings";
import { switchUnit, type Unit } from "@della-climate/server/units";
import { Accordion, Alert, Button, Fieldset, Group, NumberInput, PasswordInput, Select, Stack, Switch, Text, TextInput } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { saveSettings } from "./api";
import { pick } from "./format";

const UNITS = ["F", "C"] as const;
const VERSIONS = ["3.3", "3.4", "3.5"] as const;
const UNIT_OPTIONS = [
  { value: "F", label: "°F" },
  { value: "C", label: "°C" },
];
const SCALE_OPTIONS = [
  { value: "1", label: "Whole degrees (22 means 22°)" },
  { value: "10", label: "Tenths (220 means 22.0°)" },
];

type Props = { settings: PublicSettings; onSaved: () => void };

export const SettingsForm = ({ settings, onSaved }: Props) => {
  const [form, setForm] = useState<Settings>(settings);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: saveSettings,
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      onSaved();
    },
  });

  const setDevice = (changes: Partial<Settings["device"]>) =>
    setForm((current) => ({
      ...current,
      device: { ...current.device, ...changes },
    }));
  const setDataPoint = (name: keyof Settings["device"]["dps"], value: string) =>
    setForm((current) => ({
      ...current,
      device: {
        ...current.device,
        dps: { ...current.device.dps, [name]: value },
      },
    }));
  const setSensor = (changes: Partial<Settings["sensor"]>) =>
    setForm((current) => ({
      ...current,
      sensor: { ...current.sensor, ...changes },
    }));
  const setOutdoor = (changes: Partial<Settings["outdoor"]>) =>
    setForm((current) => ({
      ...current,
      outdoor: { ...current.outdoor, ...changes },
    }));
  const setNumber = (name: "deadband" | "maxOffset" | "minIntervalMinutes" | "changeoverMargin", value: number | string) => {
    if (typeof value === "number") setForm((current) => ({ ...current, [name]: value }));
  };
  const changeUnit = (unit: Unit | undefined) => {
    if (unit) setForm((current) => switchUnit(current, unit));
  };

  return (
    <Stack>
      <Fieldset legend="Mini-split">
        <Stack gap="sm">
          <TextInput label="IP address" placeholder="e.g. 192.168.1.50" value={form.device.ip} onChange={(event) => setDevice({ ip: event.currentTarget.value.trim() })} />
          <TextInput label="Device ID" value={form.device.id} onChange={(event) => setDevice({ id: event.currentTarget.value.trim() })} />
          <PasswordInput
            label="Local key"
            description="From the tinytuya wizard. Stays on your Umbrel."
            placeholder={settings.hasKey ? "Saved. Leave empty to keep it." : ""}
            value={form.device.key}
            onChange={(event) => setDevice({ key: event.currentTarget.value.trim() })}
          />
          <Accordion variant="contained">
            <Accordion.Item value="advanced">
              <Accordion.Control>Advanced: protocol and data points</Accordion.Control>
              <Accordion.Panel>
                <Stack gap="sm">
                  <Group grow>
                    <Select
                      label="Protocol version"
                      data={VERSIONS}
                      value={form.device.version}
                      onChange={(value) =>
                        setDevice({
                          version: pick(VERSIONS, value) ?? form.device.version,
                        })
                      }
                    />
                    <Select
                      label="Its temperature unit"
                      data={UNIT_OPTIONS}
                      value={form.device.unit}
                      onChange={(value) =>
                        setDevice({
                          unit: pick(UNITS, value) ?? form.device.unit,
                        })
                      }
                    />
                  </Group>
                  <Select label="How it sends the setpoint" data={SCALE_OPTIONS} value={String(form.device.scale)} onChange={(value) => setDevice({ scale: value === "10" ? 10 : 1 })} />
                  <Group grow>
                    <TextInput label="Power data point" value={form.device.dps.power} onChange={(event) => setDataPoint("power", event.currentTarget.value.trim())} />
                    <TextInput label="Setpoint data point" value={form.device.dps.setpoint} onChange={(event) => setDataPoint("setpoint", event.currentTarget.value.trim())} />
                    <TextInput label="Its reading data point" value={form.device.dps.current} onChange={(event) => setDataPoint("current", event.currentTarget.value.trim())} />
                  </Group>
                  <Text size="sm" c="dimmed">
                    The unit's live values are under "All data points" on the main page.
                  </Text>
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        </Stack>
      </Fieldset>

      <Fieldset legend="Room sensor">
        <Stack gap="sm">
          <TextInput
            label="ESPHome sensor URL"
            description="Use the sensor's IP address. .local names don't resolve inside the app."
            placeholder="e.g. http://192.168.1.60/sensor/temperature"
            value={form.sensor.url}
            onChange={(event) => setSensor({ url: event.currentTarget.value.trim() })}
          />
          <Select label="It reports in" data={UNIT_OPTIONS} value={form.sensor.unit} onChange={(value) => setSensor({ unit: pick(UNITS, value) ?? form.sensor.unit })} />
        </Stack>
      </Fieldset>

      <Fieldset legend="Outside temperature">
        <Stack gap="sm">
          <TextInput
            label="Town or zip code"
            description="Used to look up the current weather on Open-Meteo every minute. Only this place is sent to them. Leave empty to skip."
            placeholder="e.g. Austin or 78701"
            value={form.outdoor.place}
            onChange={(event) => setOutdoor({ place: event.currentTarget.value })}
          />
          <TextInput
            label="Outdoor ESPHome sensor URL (optional)"
            description="If you have a sensor outside, it's used instead of the weather."
            placeholder="e.g. http://192.168.1.61/sensor/outdoor_temperature"
            value={form.outdoor.sensorUrl}
            onChange={(event) => setOutdoor({ sensorUrl: event.currentTarget.value.trim() })}
          />
          {form.outdoor.sensorUrl && (
            <Select label="It reports in" data={UNIT_OPTIONS} value={form.outdoor.sensorUnit} onChange={(value) => setOutdoor({ sensorUnit: pick(UNITS, value) ?? form.outdoor.sensorUnit })} />
          )}
        </Stack>
      </Fieldset>

      <Fieldset legend="Steering">
        <Stack gap="sm">
          <Select label="Show temperatures in" data={UNIT_OPTIONS} value={form.unit} onChange={(value) => changeUnit(pick(UNITS, value))} />
          <NumberInput
            label={`Deadband (°${form.unit})`}
            description="How far the room may drift from the target before the setpoint moves."
            min={0.1}
            max={5}
            step={0.1}
            decimalScale={1}
            value={form.deadband}
            onChange={(value) => setNumber("deadband", value)}
          />
          <NumberInput
            label="Largest setpoint offset (mini-split degrees)"
            description="How far the setpoint may move away from the target."
            min={1}
            max={10}
            value={form.maxOffset}
            onChange={(value) => setNumber("maxOffset", value)}
          />
          <NumberInput
            label="Minutes between changes"
            description="At least 10 keeps the compressor from short cycling."
            min={5}
            max={120}
            value={form.minIntervalMinutes}
            onChange={(value) => setNumber("minIntervalMinutes", value)}
          />
          <Switch
            label="Switch between cool and heat"
            description="When the room ends up past your target on the wrong side, like a cold morning in Cool or a hot noon in Heat, switch modes. Each mode runs at least 30 minutes first. Going against the weather (cooling while it is colder outside than the room, or heating while it is warmer) needs twice the margin. Dry and fan only are left alone."
            checked={form.changeover}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setForm((current) => ({ ...current, changeover: checked }));
            }}
          />
          {form.changeover && (
            <NumberInput
              label={`Switch once the room is this far past the target (°${form.unit})`}
              description="Keep it wider than the deadband, so nudging the setpoint handles small swings."
              min={0.5}
              max={10}
              step={0.5}
              decimalScale={1}
              value={form.changeoverMargin}
              onChange={(value) => setNumber("changeoverMargin", value)}
            />
          )}
          <Switch
            label="Switch to fan only when nudging isn't enough"
            description="Once the setpoint is at its limit and the room is still past your target, pause the compressor on fan only, then go back to cool or heat when the room drifts back. Fan only can let the room get more humid."
            checked={form.fanFallback}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setForm((current) => ({ ...current, fanFallback: checked }));
            }}
          />
        </Stack>
      </Fieldset>

      {save.error && <Alert color="red">{save.error.message}</Alert>}
      <Group justify="flex-end">
        <Button onClick={() => save.mutate(form)} loading={save.isPending}>
          Save
        </Button>
      </Group>
    </Stack>
  );
};
