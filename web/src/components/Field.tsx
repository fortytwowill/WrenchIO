import { Stack, Text } from "@mantine/core";
import type { ReactNode } from "react";

/** A labelled read-only value on a detail page. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap={2}>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text component="div" style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
        {children === null || children === undefined || children === "" ? "—" : children}
      </Text>
    </Stack>
  );
}
