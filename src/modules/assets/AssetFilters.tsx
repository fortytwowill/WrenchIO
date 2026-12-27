import { Group, MultiSelect, Switch } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { ListParams } from "../../components/DataList";
import { EntitySelect } from "../../components/EntitySelect";
import { useAssetStatusOptions } from "../../components/status";

const id = (value: string | null) => Number(value) || null;

export function AssetFilters({ params }: { params: ListParams }) {
  const { t } = useTranslation("assets");
  const statusOptions = useAssetStatusOptions();
  const set = (key: string, value: number | null) => params.set({ [key]: value === null ? null : String(value) });
  return (
    <Group align="flex-end" wrap="wrap">
      <MultiSelect
        clearable
        label={t("fields.status")}
        placeholder={params.get("status") ? undefined : t("allStatuses")}
        data={statusOptions}
        value={params.get("status")?.split(",") ?? []}
        onChange={(v) => params.set({ status: v.join(",") || null })}
        miw={220}
      />
      <EntitySelect
        kind="location"
        label={t("fields.location")}
        value={id(params.get("location"))}
        onChange={(v) => set("location", v)}
      />
      <EntitySelect
        kind="assetCategory"
        label={t("fields.category")}
        value={id(params.get("category"))}
        onChange={(v) => set("category", v)}
      />
      <EntitySelect
        kind="user"
        label={t("fields.primaryUser")}
        value={id(params.get("primaryUser"))}
        onChange={(v) => set("primaryUser", v)}
      />
      <Switch
        label={t("showArchived")}
        checked={params.get("archived") === "1"}
        onChange={(e) => params.set({ archived: e.currentTarget.checked ? "1" : null })}
        mih={44}
        style={{ display: "flex", alignItems: "center" }}
      />
    </Group>
  );
}
