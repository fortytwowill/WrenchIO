// Work order filters. They live in the URL and apply to the list, board and calendar.
import { Button, Drawer, Group, MultiSelect, Stack, Switch, TextInput } from "@mantine/core";
import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { textFilter, type FilterField } from "../../api/hooks";
import { SearchBox, type ListParams } from "../../components/DataList";
import { EntitySelect, type EntityKind } from "../../components/EntitySelect";
import { Priority, StatusStatus } from "../../../server/lib/enums";
import { dayEnd, dayStart } from "../../lib/dates";

/** URL key, label key, picker, server field, server operation. */
const ENTITY_FILTERS: [string, string, EntityKind, string, "in" | "inm"][] = [
  ["assignee", "filters.assignee", "user", "assignedTo", "inm"],
  ["primaryUser", "fields.primaryUser", "user", "primaryUser", "in"],
  ["team", "fields.team", "team", "team", "in"],
  ["asset", "fields.asset", "asset", "asset", "in"],
  ["location", "fields.location", "location", "location", "in"],
  ["category", "fields.category", "workOrderCategory", "category", "in"],
  ["customer", "filters.customer", "customer", "customers", "inm"],
  ["createdBy", "filters.createdBy", "user", "createdBy", "in"],
  ["completedBy", "fields.completedBy", "user", "completedBy", "in"],
];
/** URL key, label key, server field, operation. */
const DATE_FILTERS: [string, string, string, "ge" | "le"][] = [
  ["createdFrom", "filters.createdFrom", "createdAt", "ge"],
  ["createdTo", "filters.createdTo", "createdAt", "le"],
  ["dueBefore", "filters.dueBefore", "dueDate", "le"],
  ["completedFrom", "filters.completedFrom", "completedOn", "ge"],
  ["completedTo", "filters.completedTo", "completedOn", "le"],
];

// "asset" and "location" also prefill the new work order form, so the filter keys are prefixed.
const urlKey = (key: string) => `f_${key}`;

/** The address keys a saved view keeps: the display, the search, the sort and the filters. Not `new` or `page`. */
export const VIEW_KEYS = [
  "view",
  "q",
  "sort",
  "dir",
  "status",
  "priority",
  "archived",
  ...ENTITY_FILTERS.map(([k]) => urlKey(k)),
  ...DATE_FILTERS.map(([k]) => k),
];

export function workOrderFilters(params: ListParams, { status = true } = {}): FilterField[] {
  const list = (key: string) => params.get(key)?.split(",") ?? [];
  const fields: FilterField[] = [{ field: "archived", operation: "eq", value: params.get("archived") === "1" }];
  if (status && list("status").length)
    fields.push({ field: "status", operation: "in", values: list("status") });
  if (list("priority").length)
    fields.push({ field: "priority", operation: "in", values: list("priority") });
  for (const [key, , , field, operation] of ENTITY_FILTERS) {
    const id = Number(params.get(urlKey(key)));
    if (id) fields.push({ field, operation, values: [id] });
  }
  for (const [key, , field, operation] of DATE_FILTERS) {
    const day = params.get(key);
    if (!day) continue;
    fields.push({ field, operation, value: operation === "ge" ? dayStart(day) : dayEnd(day) });
  }
  return [...fields, ...textFilter(params.q, ["title", "customId"])];
}

export function FilterBar({ params }: { params: ListParams }) {
  const { t } = useTranslation("work-orders");
  const [open, setOpen] = useState(false);
  const list = (key: string) => params.get(key)?.split(",") ?? [];
  const keys = [...ENTITY_FILTERS.map(([k]) => urlKey(k)), ...DATE_FILTERS.map(([k]) => k), "archived"];
  const active = keys.filter((k) => params.get(k)).length;

  return (
    <Group align="flex-end" wrap="wrap">
      <SearchBox params={params} />
      <MultiSelect
        aria-label={t("filters.status")}
        placeholder={t("filters.status")}
        clearable
        data={StatusStatus.map((s) => ({ value: s, label: t(`common:statuses.${s}`) }))}
        value={list("status")}
        onChange={(v) => params.set({ status: v.join(",") })}
        style={{ minWidth: 160 }}
      />
      <MultiSelect
        aria-label={t("filters.priority")}
        placeholder={t("filters.priority")}
        clearable
        data={Priority.map((p) => ({ value: p, label: t(`common:priorities.${p}`) }))}
        value={list("priority")}
        onChange={(v) => params.set({ priority: v.join(",") })}
        style={{ minWidth: 160 }}
      />
      <Button variant="default" leftSection={<SlidersHorizontal aria-hidden size={16} />} onClick={() => setOpen(true)}>
        {active ? t("filters.moreCount", { count: active }) : t("filters.more")}
      </Button>
      <Drawer
        opened={open}
        onClose={() => setOpen(false)}
        title={t("filters.more")}
        position="right"
        closeButtonProps={{ "aria-label": t("common:actions.close") }}
      >
        <Stack>
          {ENTITY_FILTERS.map(([key, label, kind]) => (
            <EntitySelect
              key={key}
              kind={kind}
              label={t(label)}
              value={Number(params.get(urlKey(key))) || null}
              onChange={(id) => params.set({ [urlKey(key)]: id ? String(id) : null })}
            />
          ))}
          {DATE_FILTERS.map(([key, label]) => (
            <TextInput
              key={key}
              type="date"
              label={t(label)}
              value={params.get(key) ?? ""}
              onChange={(e) => params.set({ [key]: e.currentTarget.value })}
            />
          ))}
          <Switch
            label={t("filters.archived")}
            checked={params.get("archived") === "1"}
            onChange={(e) => params.set({ archived: e.currentTarget.checked ? "1" : null })}
          />
          <Button variant="default" onClick={() => params.set(Object.fromEntries(keys.map((k) => [k, null])))}>
            {t("filters.reset")}
          </Button>
        </Stack>
      </Drawer>
    </Group>
  );
}
