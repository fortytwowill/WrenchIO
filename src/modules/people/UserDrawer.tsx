import { Alert, Avatar, Button, Drawer, Group, NumberInput, Select, Stack, Table, Text, TextInput, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Failed, Loading } from "../../components/States";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "../../lib/format";
import { PermissionEntity, type Role } from "../../models/owns/role";
import { SaveForm } from "../settings/SaveForm";
import { ShiftDialog, type ShiftConfiguration } from "./ShiftDialog";

type Details = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  jobTitle?: string | null;
  rate: number;
  language?: string | null;
  enabled: boolean;
  lastLogin?: string | null;
  createdAt?: string | null;
  createdBy?: number | null;
  role: { id: number; name: string };
  image?: { id: number; url: string } | null;
  shiftConfiguration?: ShiftConfiguration | null;
};

export function UserDrawer({ id, roles, onClose }: { id: number; roles: Role[]; onClose: () => void }) {
  const { t } = useTranslation("people");
  const query = useGet<Details>(`users/${id}`);
  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size="lg"
      title={query.data ? `${query.data.firstName} ${query.data.lastName}`.trim() : t("details")}
      closeButtonProps={{ "aria-label": t("common:actions.close") }}
    >
      {query.data ? (
        <UserDetails key={query.data.id} user={query.data} roles={roles} onClose={onClose} />
      ) : query.isError ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Loading />
      )}
    </Drawer>
  );
}

function UserDetails({ user, roles, onClose }: { user: Details; roles: Role[]; onClose: () => void }) {
  const { t } = useTranslation("people");
  const auth = useAuth();
  const isSelf = user.id === auth.user?.id;
  const canManage = auth.canEdit(PermissionEntity.PEOPLE_AND_TEAMS, user);
  const canSetRate = auth.canEditOther(PermissionEntity.PEOPLE_AND_TEAMS);
  const locked = isSelf || !canManage;
  const [shift, setShift] = useState(false);
  const save = useWrite(async (body: Record<string, unknown>) => api.patch(`users/${user.id}`, body), "users");
  const changeRole = useWrite((role: number) => api.patch(`users/${user.id}/role?role=${role}`), "users");
  const setEnabled = useWrite((enable: boolean) => api.patch(`users/${user.id}/${enable ? "enable" : "disable"}`), "users");
  const remove = useWrite(() => api.patch(`users/soft-delete/${user.id}`), "users");
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [jobTitle, setJobTitle] = useState(user.jobTitle ?? "");
  const [rate, setRate] = useState<number | string>(user.rate);
  const [roleId, setRoleId] = useState<string | null>(String(user.role.id));

  const facts: [string, string][] = [
    [t("email"), user.email],
    [t("phone"), user.phone || "—"],
    [t("jobTitle"), user.jobTitle || "—"],
    [t("rate"), formatMoney(user.rate)],
    [t("role"), user.role.name],
    [t("lastLogin"), formatDateTime(user.lastLogin)],
    [t("joined"), formatDate(user.createdAt)],
  ];

  return (
    <Stack>
      <Avatar src={user.image?.url} alt="" size={64} radius="xl" />
      {isSelf && <Alert color="blue">{t("ownAccount")}</Alert>}
      <Table>
        <Table.Tbody>
          {facts.map(([label, value]) => (
            <Table.Tr key={label}>
              <Table.Th scope="row">{label}</Table.Th>
              <Table.Td style={{ overflowWrap: "anywhere" }}>{value}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {!locked && (
        <SaveForm
          onSave={async () => {
            // The API sets omitted fields to null, so every field is sent.
            await save.mutateAsync({
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              phone: phone.trim() || null,
              jobTitle: jobTitle.trim() || null,
              rate: Number(rate) || 0,
              language: user.language,
              image: user.image ? { id: user.image.id } : null,
            });
            if (Number(roleId) !== user.role.id) await changeRole.mutateAsync(Number(roleId));
          }}
        >
          <Group grow>
            <TextInput label={t("firstName")} required value={firstName} onChange={(e) => setFirstName(e.currentTarget.value)} />
            <TextInput label={t("lastName")} required value={lastName} onChange={(e) => setLastName(e.currentTarget.value)} />
          </Group>
          <TextInput type="tel" label={t("phone")} value={phone} onChange={(e) => setPhone(e.currentTarget.value)} />
          <TextInput label={t("jobTitle")} value={jobTitle} onChange={(e) => setJobTitle(e.currentTarget.value)} />
          <NumberInput label={t("rate")} min={0} allowDecimal={false} disabled={!canSetRate} value={rate} onChange={setRate} />
          <Select
            label={t("role")}
            required
            allowDeselect={false}
            data={roles.map((r) => ({ value: String(r.id), label: r.name }))}
            value={roleId}
            onChange={setRoleId}
          />
        </SaveForm>
      )}
      {canManage && (
        <Group gap="xs">
          <Button variant="default" onClick={() => setShift(true)}>
            {t("shift.title")}
          </Button>
          {!isSelf &&
            (user.enabled ? (
              <ConfirmButton color="orange" message={t("disableConfirm")} onConfirm={() => setEnabled.mutateAsync(false)}>
                {t("disable")}
              </ConfirmButton>
            ) : (
              <Button
                variant="light"
                loading={setEnabled.isPending}
                onClick={() =>
                  setEnabled.mutate(true, {
                    onError: (e) => notifications.show({ color: "red", message: e.message || t("errorTryAgain") }),
                  })
                }
              >
                {t("enable")}
              </Button>
            ))}
          {!isSelf && (
            <ConfirmButton message={t("deleteUserConfirm")} onConfirm={() => remove.mutateAsync(undefined).then(onClose)} />
          )}
        </Group>
      )}
      <Activity id={user.id} />
      {shift && <ShiftDialog userId={user.id} config={user.shiftConfiguration} onClose={() => setShift(false)} />}
    </Stack>
  );
}

/** Work orders created and completed over the last 14 days. */
function Activity({ id }: { id: number }) {
  const { t } = useTranslation("people");
  const query = useGet<{ date: string; created: number; completed: number }[]>(`analytics/users/two-weeks/work-orders/${id}`);
  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading rows={2} />;
  const days = query.data.filter((d) => d.created || d.completed);

  return (
    <Stack gap="xs">
      <Title order={2} size="h5">
        {t("activity")}
      </Title>
      {days.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("noActivity")}
        </Text>
      ) : (
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("day")}</Table.Th>
              <Table.Th>{t("created")}</Table.Th>
              <Table.Th>{t("completed")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {days.map((day) => (
              <Table.Tr key={day.date}>
                <Table.Td>{formatDate(day.date)}</Table.Td>
                <Table.Td>{formatNumber(day.created)}</Table.Td>
                <Table.Td>{formatNumber(day.completed)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}
