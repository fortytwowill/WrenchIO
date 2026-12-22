import { Badge, Button, Group, SegmentedControl, Stack } from "@mantine/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, type Page } from "../../api/hooks";
import { DataList, SearchBox, useListParams, type Column, type ListParams } from "../../components/DataList";
import { Failed } from "../../components/States";
import { PermissionEntity, type Role } from "../../models/owns/role";
import { InviteDialog } from "./InviteDialog";
import { PendingInvitations } from "./PendingInvitations";
import { UserDrawer } from "./UserDrawer";

type UserRow = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  enabled: boolean;
  role: { id: number; name: string };
};

/** The shared search hook cannot pass `enabledOnly`, so this module posts directly. */
function useUsers(params: ListParams, showDisabled: boolean) {
  const body = {
    filterFields: params.q
      ? [
          {
            field: "firstName",
            operation: "cn",
            value: params.q,
            alternatives: [
              { field: "lastName", operation: "cn", value: params.q },
              { field: "email", operation: "cn", value: params.q },
            ],
          },
        ]
      : [],
    pageNum: params.page,
    pageSize: 20,
    sortField: params.sort,
    direction: params.dir,
  };
  return useQuery({
    queryKey: ["users", "search", body, showDisabled],
    queryFn: () => api.post<Page<UserRow>>(`users/search?enabledOnly=${!showDisabled}`, body),
    placeholderData: keepPreviousData,
  });
}

export function Users() {
  const { t } = useTranslation("people");
  const { canView, canCreate } = useAuth();
  const params = useListParams({ sort: "firstName", dir: "ASC" });
  const showDisabled = params.get("status") === "all";
  const query = useUsers(params, showDisabled);
  const roles = useGet<Role[]>("roles");
  const [selected, setSelected] = useState<number | null>(null);
  const [inviting, setInviting] = useState(false);

  const columns: Column<UserRow>[] = [
    { key: "name", label: t("name"), sort: "firstName", render: (u) => `${u.firstName} ${u.lastName}`.trim() },
    { key: "email", label: t("email"), sort: "email", render: (u) => u.email },
    { key: "role", label: t("role"), render: (u) => <Badge variant="light">{u.role.name}</Badge> },
    {
      key: "status",
      label: t("status"),
      render: (u) => (
        <Badge variant="light" color={u.enabled ? "green" : "gray"}>
          {u.enabled ? t("active") : t("disabled")}
        </Badge>
      ),
    },
  ];

  return (
    <Stack>
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap="xs" style={{ flex: 1, minWidth: 0 }} wrap="wrap">
          <SearchBox params={params} />
          <SegmentedControl
            value={showDisabled ? "all" : "active"}
            onChange={(v) => params.set({ status: v === "all" ? "all" : null })}
            data={[
              { value: "active", label: t("active") },
              { value: "all", label: t("allUsers") },
            ]}
          />
        </Group>
        {canCreate(PermissionEntity.PEOPLE_AND_TEAMS) && (
          <Button leftSection={<UserPlus aria-hidden size={16} />} onClick={() => setInviting(true)}>
            {t("invite")}
          </Button>
        )}
      </Group>

      <DataList
        columns={columns}
        query={query}
        params={params}
        onOpen={(row) => setSelected(row.id)}
      />

      {canView(PermissionEntity.PEOPLE_AND_TEAMS) && (
        <PendingInvitations canInvite={canCreate(PermissionEntity.PEOPLE_AND_TEAMS)} />
      )}
      {selected !== null && <UserDrawer id={selected} roles={roles.data ?? []} onClose={() => setSelected(null)} />}
      <InviteDialog opened={inviting} onClose={() => setInviting(false)} roles={roles.data ?? []} />
      {roles.isError && <Failed error={roles.error} onRetry={() => void roles.refetch()} />}
    </Stack>
  );
}
