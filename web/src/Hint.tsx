import { Group, Text, Tooltip } from "@mantine/core";
import type { ReactNode } from "react";

// An ⓘ that explains something; opens on hover, keyboard focus and tap
export const Info = ({ hint }: { hint: string }) => (
  <Tooltip
    label={hint}
    multiline
    w={260}
    withArrow
    events={{ hover: true, focus: true, touch: true }}
  >
    <Text
      span
      c="dimmed"
      size="sm"
      tabIndex={0}
      aria-label={hint}
      style={{ cursor: "help" }}
    >
      ⓘ
    </Text>
  </Tooltip>
);

// A label followed by its ⓘ. Don't use it inside a Switch or Checkbox label: the toggle swallows the hover and a tap flips it
export const Hint = ({ label, hint }: { label: ReactNode; hint?: string }) =>
  hint ? (
    <Group
      gap={4}
      component="span"
      wrap="nowrap"
      style={{ display: "inline-flex" }}
    >
      {label}
      <Info hint={hint} />
    </Group>
  ) : (
    label
  );
