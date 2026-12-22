import { Box, Group, Text, UnstyledButton, VisuallyHidden } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "../../lib/format";
import type { Notification } from "./api";

export function NotificationRow({ item, onOpen }: { item: Notification; onOpen: () => void }) {
  const { t } = useTranslation("notifications");
  return (
    <UnstyledButton onClick={onOpen} w="100%" py="xs" px="sm" mih={44}>
      <Group wrap="nowrap" align="flex-start" gap="sm">
        <Box aria-hidden mt={7} w={8} h={8} bg={item.seen ? "transparent" : "blue"} style={{ borderRadius: 8, flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <Text size="sm" fw={item.seen ? 400 : 700} style={{ overflowWrap: "anywhere" }}>
            {!item.seen && <VisuallyHidden>{t("unread")} </VisuallyHidden>}
            {item.message}
          </Text>
          <Text size="xs" c="dimmed">
            {formatDateTime(item.createdAt)}
          </Text>
        </div>
      </Group>
    </UnstyledButton>
  );
}
