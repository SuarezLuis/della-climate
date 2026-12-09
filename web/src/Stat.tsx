import { Stack, Text } from "@mantine/core";
import { Hint } from "./Hint";

type Props = { label: string; value: string; hint?: string };

export const Stat = ({ label, value, hint }: Props) => (
  <Stack gap={0}>
    <Text size="sm" c="dimmed">
      <Hint label={label} hint={hint} />
    </Text>
    <Text fw={600}>{value}</Text>
  </Stack>
);
