import { Card, Container, Group, Stack, Title } from "@mantine/core";
import type { ReactNode } from "react";

/** The narrow centred card every signed-out page uses. */
export function AuthCard({ title, size = 420, children }: { title: string; size?: number; children: ReactNode }) {
  return (
    <Container size={size} py="xl">
      <Stack>
        <Group gap="xs" justify="center">
          <img src="/icon.svg" alt="" width={40} height={40} />
          <Title order={1} size="h2" ta="center">
            {title}
          </Title>
        </Group>
        <Card padding="lg">{children}</Card>
      </Stack>
    </Container>
  );
}
