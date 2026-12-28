import { ActionIcon, Button, Group, Indicator, Popover, ScrollArea, Stack, Text } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { useDisclosure, useInterval } from "@mantine/hooks";
import { Bell } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Empty, QueryState } from "../../components/States";
import { useNotifications, useOpenNotification, useReadAll } from "./api";
import { NotificationRow } from "./NotificationRow";

const POLL_MS = 60_000;

export function NotificationBell() {
  const { t } = useTranslation("notifications");
  const client = useQueryClient();
  const [opened, { close, toggle }] = useDisclosure(false);
  const unread = useNotifications(0, 1, true);
  const latest = useNotifications(0, 8);
  const open = useOpenNotification();
  const { readAll, isPending } = useReadAll();
  const poll = useInterval(() => {
    if (!document.hidden) void client.invalidateQueries({ queryKey: ["notifications"] });
  }, POLL_MS);
  useEffect(() => {
    poll.start();
    return poll.stop;
  }, [poll.start, poll.stop]);
  const count = unread.data?.totalElements ?? 0;

  return (
    <Popover opened={opened} onDismiss={close} position="bottom-end" width="min(360px, 100vw - 16px)" trapFocus>
      <Popover.Target>
        <Indicator disabled={!count} label={count > 99 ? "99+" : count} size={16} offset={6} color="red">
          <ActionIcon
            variant="subtle"
            color="gray"
            size={44}
            aria-label={count ? t("bellUnread", { count }) : t("title")}
            aria-expanded={opened}
            onClick={toggle}
          >
            <Bell aria-hidden />
          </ActionIcon>
        </Indicator>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Stack gap="xs">
          <Group justify="space-between" gap="xs">
            <Text fw={700}>{t("title")}</Text>
            <Button variant="subtle" size="compact-sm" disabled={!count} loading={isPending} onClick={readAll}>
              {t("markAll")}
            </Button>
          </Group>
          <ScrollArea.Autosize mah="60vh">
            <QueryState query={latest} rows={3}>
              {({ content }) =>
                content.length === 0 ? (
                  <Empty message={t("empty")} />
                ) : (
                  content.map((n) => (
                    <NotificationRow
                      key={n.id}
                      item={n}
                      onOpen={() => {
                        close();
                        open(n);
                      }}
                    />
                  ))
                )
              }
            </QueryState>
          </ScrollArea.Autosize>
          <Button component={Link} to="/notifications" variant="default" onClick={close}>
            {t("viewAll")}
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
