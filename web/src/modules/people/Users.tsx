import { Alert, Badge, Button, Checkbox, Group, SegmentedControl, Select, Stack, Text, Textarea } from "@mantine/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useWrite, type Page } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { DataList, SearchBox, useListParams, type Column, type ListParams } from "../../components/DataList";
import { FormModal } from "../../components/FormModal";
import { Failed } from "../../components/States";
import { PermissionEntity, type Role } from "../../models/owns/role";

type UserRow = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  enabled: boolean;
  role: { id: number; name: string };
  /** Optional: the permission check reads it when the API sends it. */
  createdBy?: number | null;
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
  const { user, canCreate, canEdit } = useAuth();
  const params = useListParams({ sort: "firstName", dir: "ASC" });
  const showDisabled = params.get("status") === "all";
  const query = useUsers(params, showDisabled);
  const roles = useGet<Role[]>("roles");
  const [selected, setSelected] = useState<UserRow | null>(null);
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
        onOpen={(row) => setSelected(row)}
      />

      {selected && (
        <UserDialog
          key={selected.id}
          user={selected}
          roles={roles.data ?? []}
          isSelf={selected.id === user?.id}
          canManage={canEdit(PermissionEntity.PEOPLE_AND_TEAMS, selected)}
          onClose={() => setSelected(null)}
        />
      )}
      <InviteDialog opened={inviting} onClose={() => setInviting(false)} roles={roles.data ?? []} />
      {roles.isError && <Failed error={roles.error} onRetry={() => void roles.refetch()} />}
    </Stack>
  );
}

function UserDialog({
  user,
  roles,
  isSelf,
  canManage,
  onClose,
}: {
  user: UserRow;
  roles: Role[];
  isSelf: boolean;
  canManage: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("people");
  const [roleId, setRoleId] = useState<string | null>(String(user.role.id));
  const [error, setError] = useState<string | null>(null);
  const changeRole = useWrite(
    (vars: { id: number; role: number }) => api.patch(`users/${vars.id}/role?role=${vars.role}`),
    "users",
  );
  const setEnabled = useWrite(
    (vars: { id: number; enable: boolean }) => api.patch(`users/${vars.id}/${vars.enable ? "enable" : "disable"}`),
    "users",
  );
  const name = `${user.firstName} ${user.lastName}`.trim();
  const locked = isSelf || !canManage;

  const enable = () =>
    setEnabled
      .mutateAsync({ id: user.id, enable: true })
      .then(onClose)
      .catch((e: unknown) => setError((e instanceof Error && e.message) || t("errorTryAgain")));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={name}
      submitLabel={t("saveRole")}
      onSubmit={() => changeRole.mutateAsync({ id: user.id, role: Number(roleId) })}
    >
      <Text size="sm">{user.email}</Text>
      {isSelf && <Alert color="blue">{t("ownAccount")}</Alert>}
      {!isSelf && !canManage && <Alert color="gray">{t("cannotManage")}</Alert>}
      <Select
        label={t("role")}
        required
        allowDeselect={false}
        disabled={locked}
        data={roles.map((r) => ({ value: String(r.id), label: r.name }))}
        value={roleId}
        onChange={setRoleId}
      />
      {error && (
        <Alert color="red" role="alert">
          {error}
        </Alert>
      )}
      {!locked && (
        <Group justify="flex-start">
          {user.enabled ? (
            <ConfirmButton
              message={t("disableConfirm")}
              onConfirm={() => setEnabled.mutateAsync({ id: user.id, enable: false }).then(onClose)}
            >
              {t("disable")}
            </ConfirmButton>
          ) : (
            <Button type="button" variant="light" onClick={() => void enable()}>
              {t("enable")}
            </Button>
          )}
        </Group>
      )}
    </FormModal>
  );
}

type InviteBody = { role: { id: number }; emails: string[]; disableSendingEmail: boolean };

function InviteDialog({ opened, onClose, roles }: { opened: boolean; onClose: () => void; roles: Role[] }) {
  const { t } = useTranslation("people");
  const [roleId, setRoleId] = useState<string | null>(null);
  const [emails, setEmails] = useState("");
  const [skipEmail, setSkipEmail] = useState(false);
  const invite = useWrite((body: InviteBody) => api.post("users/invite", body), "users");

  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      title={t("invite")}
      submitLabel={t("sendInvites")}
      onSubmit={() =>
        invite.mutateAsync({
          role: { id: Number(roleId) },
          emails: emails.split(/[\s,;]+/).filter(Boolean),
          disableSendingEmail: skipEmail,
        })
      }
    >
      <Select
        label={t("role")}
        required
        allowDeselect={false}
        data={roles.map((r) => ({ value: String(r.id), label: r.name }))}
        value={roleId}
        onChange={setRoleId}
      />
      <Textarea
        label={t("inviteEmails")}
        description={t("inviteHelp")}
        required
        autosize
        minRows={3}
        value={emails}
        onChange={(e) => setEmails(e.currentTarget.value)}
      />
      <Checkbox label={t("skipEmail")} checked={skipEmail} onChange={(e) => setSkipEmail(e.currentTarget.checked)} />
    </FormModal>
  );
}
