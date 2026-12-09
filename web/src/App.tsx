import {
  Alert,
  Button,
  Container,
  Grid,
  Group,
  Loader,
  Modal,
  Stack,
  Title,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";
import { fetchStatus } from "./api";
import { ControlsCard } from "./ControlsCard";
import { HistoryCard } from "./HistoryCard";
import { NowCard } from "./NowCard";
import { ScheduleForm } from "./ScheduleForm";
import { SettingsForm } from "./SettingsForm";

export const App = () => {
  const [opened, { open, close }] = useDisclosure(false);
  const [scheduleOpened, schedule] = useDisclosure(false);
  const status = useQuery({
    queryKey: ["status"],
    queryFn: fetchStatus,
    refetchInterval: 15_000,
  });
  const data = status.data;
  const needsSetup =
    data !== undefined && (!data.settings.hasKey || !data.settings.sensor.url);

  return (
    <Container fluid maw={1600} py="lg">
      <Stack>
        <Group justify="space-between">
          <Title order={2}>Della Climate</Title>
          <Group gap="sm">
            <Button variant="default" onClick={schedule.open} disabled={!data}>
              Schedule
              {data && data.settings.schedule.length > 0
                ? ` (${data.settings.schedule.length})`
                : ""}
            </Button>
            <Button variant="default" onClick={open} disabled={!data}>
              Settings
            </Button>
          </Group>
        </Group>
        {status.isPending && <Loader />}
        {status.error && (
          <Alert color="red" title="Can't reach the app">
            {status.error.message}
          </Alert>
        )}
        {needsSetup && (
          <Alert title="Finish setup">
            Open Settings to add the mini-split's local key and your room
            sensor's URL.
          </Alert>
        )}
        {data && (
          <Grid gap="md">
            <Grid.Col span={{ base: 12, lg: 5 }}>
              <Stack>
                <NowCard data={data} />
                <HistoryCard unit={data.settings.unit} />
              </Stack>
            </Grid.Col>
            <Grid.Col span={{ base: 12, lg: 7 }}>
              <ControlsCard dps={data.status.dps} />
            </Grid.Col>
          </Grid>
        )}
      </Stack>
      <Modal opened={opened} onClose={close} title="Settings" size="lg">
        {data && <SettingsForm settings={data.settings} onSaved={close} />}
      </Modal>
      <Modal
        opened={scheduleOpened}
        onClose={schedule.close}
        title="Schedule"
        size="lg"
      >
        {data && (
          <ScheduleForm settings={data.settings} onSaved={schedule.close} />
        )}
      </Modal>
    </Container>
  );
};
