// Status board: one column per status. Cards move with a menu, so it works with touch and keyboard.
import { ActionIcon, Anchor, Badge, Card, Group, Menu, Paper, ScrollArea, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { ArrowRightLeft } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "../../app/auth";
import { useSearch } from "../../api/hooks";
import type { ListParams } from "../../components/DataList";
import { Failed, Loading } from "../../components/States";
import { formatDate, formatNumber } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import { explain, labelOf, STATUSES, type Status, type WorkOrder } from "./api";
import { workOrderFilters } from "./filters";
import { CompleteForm, useStatusChange } from "./status";

const SIZE = 50;

export default function Board({ params }: { params: ListParams }) {
  const statuses = params.get("status")?.split(",");
  return (
    <ScrollArea type="auto" offsetScrollbars>
      <Group align="flex-start" wrap="nowrap" gap="sm">
        {STATUSES.filter((s) => !statuses || statuses.includes(s)).map((status) => (
          <BoardColumn key={status} status={status} params={params} />
        ))}
      </Group>
    </ScrollArea>
  );
}

function BoardColumn({ status, params }: { status: Status; params: ListParams }) {
  const { t } = useTranslation("work-orders");
  const query = useSearch<WorkOrder>("work-orders", {
    filterFields: [
      ...workOrderFilters(params, { status: false }),
      { field: "status", operation: "in", values: [status], value: "", enumName: "STATUS" },
    ],
    pageNum: 0,
    pageSize: SIZE,
    sortField: "dueDate",
    direction: "ASC",
  });
  const total = query.data?.totalElements;

  return (
    <Paper withBorder p="xs" w={280} style={{ flexShrink: 0 }} component="section" aria-label={t(`status.${status}`)}>
      <Stack gap="xs">
        <Group justify="space-between">
          <Title order={2} size="h5">
            {t(`status.${status}`)}
          </Title>
          {total !== undefined && <Badge variant="default">{formatNumber(total)}</Badge>}
        </Group>
        {query.isError && !query.data ? (
          <Failed error={query.error} onRetry={() => void query.refetch()} />
        ) : !query.data ? (
          <Loading rows={2} />
        ) : (
          query.data.content.map((w) => <BoardCard key={w.id} wo={w} />)
        )}
        {total === 0 && (
          <Text size="sm" c="dimmed">
            {t("board.empty")}
          </Text>
        )}
        {!!total && total > SIZE && (
          <Text size="xs" c="dimmed">
            {t("board.truncated", { count: SIZE })}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}

function BoardCard({ wo }: { wo: WorkOrder }) {
  const { t } = useTranslation("work-orders");
  const { canEdit } = useAuth();
  const change = useStatusChange(wo);
  const [completing, setCompleting] = useState(false);
  const move = (status: Status) =>
    status === "COMPLETE"
      ? setCompleting(true)
      : void change({ status }).catch((e: unknown) =>
          notifications.show({ color: "red", autoClose: false, message: explain(e, t) }),
        );

  return (
    <Card withBorder p="xs">
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <Stack gap={2} style={{ minWidth: 0 }}>
          <Anchor component={Link} to={`/work-orders/${wo.id}`} fw={600} style={{ overflowWrap: "anywhere" }}>
            {wo.title}
          </Anchor>
          <Text size="xs" c="dimmed">
            {[wo.customId, t(`priorities.${wo.priority}`), labelOf(wo.primaryUser)].filter(Boolean).join(" · ")}
          </Text>
          {wo.dueDate && (
            <Text size="xs" c="dimmed">
              {t("fields.dueDate")}: {formatDate(wo.dueDate)}
            </Text>
          )}
        </Stack>
        {canEdit(PermissionEntity.WORK_ORDERS, wo) && !wo.archived && (
          <Menu position="bottom-end">
            <Menu.Target>
              <ActionIcon variant="subtle" size={44} aria-label={t("board.move", { name: wo.title })}>
                <ArrowRightLeft aria-hidden size={18} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              {STATUSES.filter((s) => s !== wo.status).map((s) => (
                <Menu.Item key={s} onClick={() => move(s)}>
                  {t(`status.${s}`)}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      {completing && (
        <CompleteForm
          wo={wo}
          onSubmit={(body) => change({ status: "COMPLETE", ...body })}
          onClose={() => setCompleting(false)}
        />
      )}
    </Card>
  );
}
