// Status board: one column per status. Cards move with a menu, so it works with touch and keyboard.
import { ActionIcon, Anchor, Badge, Card, Group, Menu, Paper, ScrollArea, Stack, Text, Title } from "@mantine/core";
import { ArrowRightLeft } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "../../app/auth";
import { useSearch } from "../../api/hooks";
import type { ListParams } from "../../components/DataList";
import { QueryState } from "../../components/States";
import { formatDate, formatNumber, nameOf } from "../../lib/format";
import { PermissionEntity } from "../../app/permissions";
import { StatusStatus } from "../../../server/lib/enums";
import { notifyError } from "../../lib/notify";
import type { WorkOrder } from "./api";
import { workOrderFilters } from "./filters";
import { CompleteForm, useStatusChange } from "./status";

const SIZE = 50;

export default function Board({ params }: { params: ListParams }) {
  const statuses = params.get("status")?.split(",");
  return (
    <ScrollArea type="auto" offsetScrollbars>
      <Group align="flex-start" wrap="nowrap" gap="sm">
        {StatusStatus.filter((s) => !statuses || statuses.includes(s)).map((status) => (
          <BoardColumn key={status} status={status} params={params} />
        ))}
      </Group>
    </ScrollArea>
  );
}

function BoardColumn({ status, params }: { status: StatusStatus; params: ListParams }) {
  const { t } = useTranslation("work-orders");
  const query = useSearch<WorkOrder>("work-orders", {
    filterFields: [
      ...workOrderFilters(params, { status: false }),
      { field: "status", operation: "in", values: [status] },
    ],
    pageNum: 0,
    pageSize: SIZE,
    sortField: "dueDate",
    direction: "ASC",
  });
  const total = query.data?.totalElements;

  return (
    <Paper withBorder p="xs" w={280} style={{ flexShrink: 0 }} component="section" aria-label={t(`common:statuses.${status}`)}>
      <Stack gap="xs">
        <Group justify="space-between">
          <Title order={2} size="h5">
            {t(`common:statuses.${status}`)}
          </Title>
          {total !== undefined && <Badge variant="default">{formatNumber(total)}</Badge>}
        </Group>
        <QueryState query={query} rows={2}>
          {(data) => data.content.map((w) => <BoardCard key={w.id} wo={w} />)}
        </QueryState>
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
  const move = (status: StatusStatus) =>
    status === "COMPLETE"
      ? setCompleting(true)
      : void change({ status }).catch(notifyError);

  return (
    <Card withBorder p="xs">
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <Stack gap={2} style={{ minWidth: 0 }}>
          <Anchor component={Link} to={`/work-orders/${wo.id}`} fw={600} style={{ overflowWrap: "anywhere" }}>
            {wo.title}
          </Anchor>
          <Text size="xs" c="dimmed">
            {[wo.customId, t(`common:priorities.${wo.priority}`), nameOf(wo.primaryUser)].filter(Boolean).join(" · ")}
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
              {StatusStatus.filter((s) => s !== wo.status).map((s) => (
                <Menu.Item key={s} onClick={() => move(s)}>
                  {t(`common:statuses.${s}`)}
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
