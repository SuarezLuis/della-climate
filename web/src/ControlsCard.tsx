import { CONTROLS, currentValue, FLAGS, flagOn } from "@della-climate/server/controls";
import type { DataPoints } from "@della-climate/server/della";
import { Alert, Card, Group, Select, SimpleGrid, Switch, Text } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setControl } from "./api";

type Props = { dps: DataPoints | null };

export const ControlsCard = ({ dps }: Props) => {
  const queryClient = useQueryClient();
  const set = useMutation({
    mutationFn: ({ name, value }: { name: string; value: string }) => setControl(name, value),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  return (
    <Card withBorder padding="lg">
      <Text fw={600} mb="md">
        Mini-split
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        {CONTROLS.map((control) => (
          <Select
            key={control.name}
            label={control.label}
            data={control.options.map(({ value, label }) => ({ value, label }))}
            value={dps ? currentValue(control, dps) : null}
            placeholder={dps ? "Unknown" : "Not connected"}
            disabled={!dps || set.isPending}
            allowDeselect={false}
            onChange={(value) => value && set.mutate({ name: control.name, value })}
          />
        ))}
      </SimpleGrid>
      <Group mt="lg">
        {FLAGS.map((flag) => (
          <Switch
            key={flag.name}
            label={flag.label}
            checked={dps ? flagOn(dps, flag.bit) === true : false}
            disabled={!dps || set.isPending || flagOn(dps, flag.bit) === null}
            onChange={(event) => set.mutate({ name: flag.name, value: event.currentTarget.checked ? "on" : "off" })}
          />
        ))}
      </Group>
      {set.error && (
        <Alert color="red" mt="md">
          {set.error.message}
        </Alert>
      )}
    </Card>
  );
};
