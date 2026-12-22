import { Button, Card, Group, Pagination, SegmentedControl, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { PageHeader } from "../../components/PageHeader";
import { Empty, Failed, Loading } from "../../components/States";
import { useNotifications, useOpenNotification, useReadAll } from "./api";
import { NotificationRow } from "./NotificationRow";

export default function NotificationsPage() {
  const { t } = useTranslation("notifications");
  const [params, setParams] = useSearchParams();
  const page = Math.max(0, Number(params.get("page") ?? 1) - 1) || 0;
  const unreadOnly = params.get("filter") === "unread";
  const query = useNotifications(page, 20, unreadOnly);
  const open = useOpenNotification();
  const readAll = useReadAll();
  const set = (next: Record<string, string>) => setParams(next, { replace: true });

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          <Button variant="default" loading={readAll.isPending} onClick={() => readAll.mutate(undefined)}>
            {t("markAll")}
          </Button>
        }
      />
      <Group>
        <SegmentedControl
          aria-label={t("filter")}
          value={unreadOnly ? "unread" : "all"}
          onChange={(v) => set(v === "unread" ? { filter: v } : {})}
          data={[
            { value: "all", label: t("all") },
            { value: "unread", label: t("unreadOnly") },
          ]}
        />
      </Group>
      {query.isError && !query.data ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Loading />
      ) : query.data.content.length === 0 ? (
        <Empty message={t("empty")} />
      ) : (
        <>
          <Card padding={0}>
            {query.data.content.map((n) => (
              <NotificationRow key={n.id} item={n} onOpen={() => open(n)} />
            ))}
          </Card>
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {t("common:pageOf", { total: query.data.totalElements })}
            </Text>
            {query.data.totalPages > 1 && (
              <Pagination
                total={query.data.totalPages}
                value={page + 1}
                onChange={(p) => set({ page: String(p), ...(unreadOnly ? { filter: "unread" } : {}) })}
              />
            )}
          </Group>
        </>
      )}
    </Stack>
  );
}
