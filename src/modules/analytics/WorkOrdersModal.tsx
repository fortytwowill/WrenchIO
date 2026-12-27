import { Anchor, Badge, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useSearch, type FilterField } from "../../api/hooks";
import { Empty, QueryState } from "../../components/States";
import { formatDate, formatNumber } from "../../lib/format";

type Row = { id: number; customId: string | null; title: string; status: string; priority: string; createdAt: string };

/** The work orders behind a number. Mount it with a fresh `key` per drill-down so paging restarts. */
export function WorkOrdersModal({ title, filters, onClose }: { title: string; filters: FilterField[]; onClose: () => void }) {
  const { t } = useTranslation("analytics");
  const [page, setPage] = useState(0);
  const query = useSearch<Row>("work-orders", { filterFields: filters, pageNum: page, pageSize: 20, sortField: "createdAt", direction: "DESC" });

  return (
    <Modal opened onClose={onClose} title={title} size="lg" closeButtonProps={{ "aria-label": t("common:actions.close"), size: 44 }}>
      <QueryState query={query}>
        {(data) =>
          !data.content.length ? (
            <Empty />
          ) : (
            <Stack gap="sm">
              <Text size="sm" c="dimmed" role="status">
                {t("modal.total", { value: formatNumber(data.totalElements) })}
              </Text>
              {data.content.map((w) => (
                <div key={w.id}>
                  <Anchor component={Link} to={`/work-orders/${w.id}`} display="block" mih={24} style={{ overflowWrap: "anywhere" }}>
                    {w.customId ? `${w.customId} · ${w.title}` : w.title}
                  </Anchor>
                  <Group gap="xs">
                    <Badge variant="light">{t(`common:statuses.${w.status}`)}</Badge>
                    <Badge variant="outline">{t(`common:priorities.${w.priority}`)}</Badge>
                    <Text size="xs" c="dimmed">
                      {formatDate(w.createdAt)}
                    </Text>
                  </Group>
                </div>
              ))}
              {data.totalPages > 1 && (
                <Group justify="space-between">
                  <Button variant="default" mih={44} disabled={page === 0} onClick={() => setPage(page - 1)}>
                    {t("modal.previous")}
                  </Button>
                  <Button variant="default" mih={44} disabled={page + 1 >= data.totalPages} onClick={() => setPage(page + 1)}>
                    {t("modal.next")}
                  </Button>
                </Group>
              )}
            </Stack>
          )
        }
      </QueryState>
    </Modal>
  );
}
