import { Group, Text, Tooltip } from "@mantine/core";
import type { ReactNode } from "react";

// A label with an ⓘ that explains it; opens on hover, keyboard focus and tap
export const Hint = ({ label, hint }: { label: ReactNode; hint?: string }) =>
  hint ? (
    <Group gap={4} component="span" wrap="nowrap" style={{ display: "inline-flex" }}>
      {label}
      <Tooltip label={hint} multiline w={260} withArrow events={{ hover: true, focus: true, touch: true }}>
        <Text span c="dimmed" size="sm" tabIndex={0} aria-label={hint} style={{ cursor: "help" }}>
          ⓘ
        </Text>
      </Tooltip>
    </Group>
  ) : (
    label
  );
