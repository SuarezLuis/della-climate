import { CONTROLS, currentValue, DP_NAMES, FLAGS, flagOn, faults, STATUS } from "@della-climate/server/controls";
import type { DataPoints } from "@della-climate/server/della";
import { Accordion, Alert, Card, Divider, Group, Select, SimpleGrid, Switch, Table, Text } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AirflowPicker } from "./AirflowPicker";
import { Hint, Info } from "./Hint";
import { setControl } from "./api";
import { Stat } from "./Stat";

type Props = { dps: DataPoints | null };

const AIRFLOW = ["vertical", "horizontal"];

export const ControlsCard = ({ dps }: Props) => {
  const queryClient = useQueryClient();
  const set = useMutation({
    mutationFn: ({ name, value }: { name: string; value: string }) => setControl(name, value),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const selects = (more: boolean) =>
    CONTROLS.filter((control) => (control.more ?? false) === more && !AIRFLOW.includes(control.name)).map((control) => (
      <Select
        key={control.name}
        label={<Hint label={control.label} hint={control.hint} />}
        data={control.options.map(({ value, label }) => ({ value, label }))}
        value={dps ? currentValue(control, dps) : null}
        placeholder={dps ? "Unknown" : "Not connected"}
        disabled={!dps || set.isPending}
        allowDeselect={false}
        onChange={(value) => value && set.mutate({ name: control.name, value })}
      />
    ));
  const codes = dps ? faults(dps) : [];

  return (
    <Card withBorder padding="lg">
      <Text fw={600} mb="md">
        Mini-split
      </Text>
      {codes.length > 0 && (
        <Alert color="red" mb="md" title="The unit reports a fault">
          {codes.join(", ")}: look the code up in the unit's manual.
        </Alert>
      )}
      <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }}>{selects(false)}</SimpleGrid>
      <SimpleGrid cols={{ base: 1, xs: 2 }} mt="lg">
        {CONTROLS.filter((control) => AIRFLOW.includes(control.name)).map((control) => (
          <AirflowPicker
            key={control.name}
            control={control}
            side={control.name === "vertical"}
            value={dps ? currentValue(control, dps) : null}
            disabled={!dps || set.isPending}
            onPick={(value) => set.mutate({ name: control.name, value })}
          />
        ))}
      </SimpleGrid>
      <Group mt="lg">
        {FLAGS.map((flag) => (
          <Group key={flag.name} gap={4} wrap="nowrap">
            <Switch
              label={flag.label}
              checked={dps ? flagOn(dps, flag.bit) === true : false}
              disabled={!dps || set.isPending || flagOn(dps, flag.bit) === null}
              onChange={(event) => set.mutate({ name: flag.name, value: event.currentTarget.checked ? "on" : "off" })}
            />
            <Info hint={flag.hint} />
          </Group>
        ))}
      </Group>

      <Divider my="md" />
      <SimpleGrid cols={{ base: 2, sm: 4 }}>
        {STATUS.map((item) => (
          <Stat key={item.dp} label={item.label} hint={item.hint} value={typeof dps?.[item.dp] === "boolean" ? (dps[item.dp] ? item.on : item.off) : "Unknown"} />
        ))}
        <Stat label="Air quality" hint="Reported by the unit. Models without an air sensor may always say great." value={typeof dps?.["125"] === "string" ? String(dps["125"]) : "Unknown"} />
      </SimpleGrid>

      <Accordion mt="md" variant="contained">
        <Accordion.Item value="more">
          <Accordion.Control>More settings</Accordion.Control>
          <Accordion.Panel>
            <Text size="sm" c="dimmed" mb="sm">
              Settings the unit accepts that Smart Life has no button for. Some may do nothing on this model.
            </Text>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>{selects(true)}</SimpleGrid>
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

      {set.error && (
        <Alert color="red" mt="md">
          {set.error.message}
        </Alert>
      )}
    </Card>
  );
};
