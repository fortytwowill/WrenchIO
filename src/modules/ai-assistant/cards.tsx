/** Records the assistant found, and drafts it prepared. Drafts open the normal forms; nothing is saved here. */
import { Badge, Button, Card as Panel, Group, Stack, Text } from "@mantine/core";
import dayjs from "dayjs";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "../../app/auth";
import { PermissionEntity } from "../../app/permissions";
import { AssetStatusBadge, WorkOrderStatusBadge } from "../../components/status";
import { useFieldConfig } from "../../components/field-config";
import { formatDay } from "../../lib/format";
import { RequestStatusBadge } from "../requests/StatusBadge";
import RequestForm from "../requests/RequestForm";
import { WorkOrderForm } from "../work-orders/WorkOrderForm";
import type { Prefill } from "../work-orders/api";
import type { AssetStatus, Priority, StatusStatus } from "../../../server/lib/enums";
import type { Card as RecordCardData } from "../../../server/lib/ai-types";
import { useAssistantChat, type Created, type DraftEntry } from "./chat";

const PATHS: Record<RecordCardData["kind"], string> = {
  workOrder: "/work-orders",
  request: "/requests",
  asset: "/assets",
  part: "/parts",
  location: "/locations",
  preventiveMaintenance: "/preventive-maintenances",
};

export function RecordCard({ card }: { card: RecordCardData }) {
  const { t } = useTranslation("ai-assistant");
  const { t: tc } = useTranslation("common");
  return (
    <Panel component={Link} to={`${PATHS[card.kind]}/${card.id}`} withBorder padding="sm">
      <Stack gap={4}>
        <Text size="xs" c="dimmed">
          {t(`kinds.${card.kind}`)}
          {card.ref ? ` · ${card.ref}` : ""}
        </Text>
        <Text fw={600}>{card.title}</Text>
        <Group gap="xs" wrap="wrap">
          {card.kind === "workOrder" && card.status && <WorkOrderStatusBadge status={card.status as StatusStatus} />}
          {card.kind === "request" && card.status && <RequestStatusBadge status={card.status as "PENDING" | "APPROVED" | "REJECTED"} />}
          {card.kind === "asset" && card.status && <AssetStatusBadge status={card.status as AssetStatus} />}
          {card.priority && card.priority !== "NONE" && <Badge variant="light">{tc(`priorities.${card.priority as Priority}`)}</Badge>}
          {card.stock && card.stock.quantity < card.stock.min && (
            <Badge color="red" variant="light">
              {tc("parts:lowStock")}
            </Badge>
          )}
        </Group>
        {card.date && <Text size="sm">{t(card.kind === "preventiveMaintenance" ? "nextDue" : "due", { date: formatDay(card.date) })}</Text>}
        {card.stock && (
          <Text size="sm">{t("stock", { quantity: card.stock.quantity, unit: card.stock.unit, min: card.stock.min })}</Text>
        )}
        {card.context && <Text size="sm" c="dimmed">{card.context}</Text>}
      </Stack>
    </Panel>
  );
}

export function DraftCard({ draft, turnId, index }: { draft: DraftEntry; turnId: number; index: number }) {
  const { t } = useTranslation("ai-assistant");
  const { t: tc } = useTranslation("common");
  const { canCreate } = useAuth();
  const { setCreated } = useAssistantChat();
  const [open, setOpen] = useState(false);
  const isWorkOrder = draft.kind === "workOrder";
  const config = useFieldConfig(isWorkOrder ? "workOrder" : "request");
  // A field the company hides is neither shown nor filled in from the draft.
  const shows = (field: string) => !isWorkOrder || config.shown(field);
  const prefill: Prefill = {
    title: draft.title,
    description: shows("description") ? draft.description : "",
    priority: shows("priority") ? draft.priority : "NONE",
    dueDate: shows("dueDate") && draft.dueDate ? (isWorkOrder ? dayjs(draft.dueDate).hour(12).toISOString() : draft.dueDate) : null,
    asset: shows("asset") ? (draft.asset?.id ?? null) : null,
    location: shows("location") ? (draft.location?.id ?? null) : null,
  };
  const created: Created | undefined = draft.created;
  const save = (saved: Created) => setCreated(turnId, index, saved);

  return (
    <Panel withBorder padding="sm">
      <Stack gap="xs">
        <Text size="xs" c="dimmed">
          {t(isWorkOrder ? "draftWorkOrder" : "draftRequest")}
        </Text>
        <Text fw={600}>{draft.title}</Text>
        {shows("description") && draft.description && <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>{draft.description}</Text>}
        <Group gap="xs" wrap="wrap">
          {shows("priority") && draft.priority !== "NONE" && <Badge variant="light">{tc(`priorities.${draft.priority}`)}</Badge>}
          {prefill.dueDate && <Text size="sm">{t("due", { date: formatDay(draft.dueDate!) })}</Text>}
          {draft.asset && shows("asset") && <Text size="sm">{draft.asset.name}</Text>}
          {draft.location && shows("location") && <Text size="sm">{draft.location.name}</Text>}
        </Group>
        {created ? (
          <Button component={Link} to={`${isWorkOrder ? "/work-orders" : "/requests"}/${created.id}`} variant="light" w="fit-content">
            {t("created", { ref: created.ref })}
          </Button>
        ) : (
          canCreate(isWorkOrder ? PermissionEntity.WORK_ORDERS : PermissionEntity.REQUESTS) && (
            <Button variant="default" w="fit-content" onClick={() => setOpen(true)}>
              {t("review")}
            </Button>
          )
        )}
      </Stack>
      {open && isWorkOrder && (
        <WorkOrderForm
          prefill={prefill}
          onSaved={(saved) => save({ id: saved.id, ref: saved.customId || saved.title })}
          onClose={() => setOpen(false)}
        />
      )}
      {open && !isWorkOrder && (
        <RequestForm
          prefill={{ ...prefill, dueDate: prefill.dueDate ?? "", asset: prefill.asset ?? null, location: prefill.location ?? null }}
          onSaved={(saved) => save({ id: saved.id, ref: saved.customId || saved.title })}
          onClose={() => setOpen(false)}
        />
      )}
    </Panel>
  );
}
