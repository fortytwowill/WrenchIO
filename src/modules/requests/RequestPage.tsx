import { Alert, Anchor, Button, Group, Select, SimpleGrid, Stack, Text, Textarea } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useRemove, useWrite } from "../../api/hooks";
import { CustomFieldList } from "../../components/CustomFields";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Field } from "../../components/Field";
import { FormModal } from "../../components/FormModal";
import { FileList } from "../../components/Files";
import { PageHeader } from "../../components/PageHeader";
import { Failed, Loading } from "../../components/States";
import { formatDate, formatDay, personName } from "../../lib/format";
import type { AssetStatus } from "../../../server/lib/enums";
import { useAssetStatusOptions } from "../../components/status";
import { PermissionEntity } from "../../app/permissions";
import type { Request } from "./types";
import RequestForm from "./RequestForm";
import { StatusBadge } from "./StatusBadge";

export default function RequestPage() {
  const { id } = useParams();
  const requestId = Number(id);
  const { t } = useTranslation("requests");
  const { canView, canEdit, canEditOther, canDelete, canCreate, user } = useAuth();
  const navigate = useNavigate();
  const query = useGet<Request>(`requests/${requestId}`, Number.isFinite(requestId));
  const remove = useRemove("requests");
  const approve = useWrite(
    (input: { assetStatus: AssetStatus | null; updatedAt: string }) => api.patch<{ id: number }>(`requests/${requestId}/approve`, input),
    "requests",
    "work-orders",
    "assets",
  );
  const reject = useWrite(
    (reason: string) => api.patch<Request>(`requests/${requestId}/cancel?reason=${encodeURIComponent(reason)}`),
    "requests",
  );
  const [editing, setEditing] = useState(false);
  /** The version of the request the open dialog approves. The server refuses it once the request changed. */
  const [approving, setApproving] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);

  if (query.isPending) return <Loading />;
  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  const r = query.data;

  // The server accepts approve and reject only from these roles.
  const decides =
    (canView(PermissionEntity.SETTINGS) || user?.role.code === "LIMITED_ADMIN") && canEditOther(PermissionEntity.REQUESTS);
  const pending = !r.cancelled && !r.workOrder;
  const canApprove = pending && decides && canCreate(PermissionEntity.WORK_ORDERS);

  return (
    <>
      <PageHeader
        title={r.title}
        back="/requests"
        actions={
          <>
            {pending && canEdit(PermissionEntity.REQUESTS, r) && (
              <Button variant="default" onClick={() => setEditing(true)}>
                {t("actions.edit")}
              </Button>
            )}
            {canApprove && <Button onClick={() => setApproving(r.updatedAt)}>{t("actions.approve")}</Button>}
            {pending && decides && (
              <Button variant="default" color="red" onClick={() => setRejecting(true)}>
                {t("actions.reject")}
              </Button>
            )}
            {canDelete(PermissionEntity.REQUESTS, r) && (
              <ConfirmButton message={t("messages.confirmDelete")} onConfirm={async () => {
                await remove.mutateAsync(requestId);
                navigate("/requests");
              }}>
                {t("actions.deleteRequest")}
              </ConfirmButton>
            )}
          </>
        }
      />
      <Stack>
        <Group>
          <StatusBadge request={r} />
        </Group>
        {r.cancelled && (
          <Alert color="red" title={t("fields.reason")}>
            {r.cancellationReason}
          </Alert>
        )}
        {r.requestPortal && (
          <Alert color="blue">
            {t("fields.portal")}: {r.requestPortal.title}
          </Alert>
        )}
        {r.image && (
          <img
            src={r.image.url}
            alt={r.image.name}
            style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 8, objectFit: "cover", alignSelf: "flex-start" }}
          />
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label={t("fields.id")}>{r.customId}</Field>
          <Field label={t("fields.createdAt")}>{formatDate(r.createdAt)}</Field>
          <Field label={t("fields.priority")}>{t(`common:priorities.${r.priority}`)}</Field>
          <Field label={t("fields.dueDate")}>{formatDay(r.dueDate)}</Field>
          <Field label={t("fields.contact")}>{r.contact}</Field>
          <Field label={t("fields.primaryUser")}>{r.primaryUser ? personName(r.primaryUser) : null}</Field>
          <Field label={t("fields.asset")}>
            {r.asset && (
              <Anchor component={Link} to={`/assets/${r.asset.id}`}>
                {r.asset.name}
              </Anchor>
            )}
          </Field>
          <Field label={t("fields.location")}>
            {r.location && (
              <Anchor component={Link} to={`/locations/${r.location.id}`}>
                {r.location.name}
              </Anchor>
            )}
          </Field>
          <Field label={t("fields.team")}>{r.team?.name}</Field>
          <Field label={t("fields.category")}>{r.category?.name}</Field>
        </SimpleGrid>
        <Field label={t("fields.description")}>{r.description}</Field>
        <CustomFieldList values={r.customFieldValues} />
        {r.workOrder && (
          <Field label={t("fields.workOrder")}>
            <Anchor component={Link} to={`/work-orders/${r.workOrder.id}`}>
              {r.workOrder.title}
            </Anchor>
          </Field>
        )}
        {r.files.length > 0 && (
          <Field label={t("fields.files")}>
            <FileList files={r.files} />
          </Field>
        )}
      </Stack>
      {editing && <RequestForm request={r} onClose={() => setEditing(false)} />}
      {approving && (
        <ApproveDialog
          setsStatus={!!r.asset && canEditOther(PermissionEntity.ASSETS)}
          onClose={() => setApproving(null)}
          onApprove={async (assetStatus) => {
            const workOrder = await approve.mutateAsync({ assetStatus, updatedAt: approving }).catch((error: unknown) => {
              void query.refetch();
              throw error;
            });
            navigate(`/work-orders/${workOrder.id}`);
          }}
        />
      )}
      {rejecting && (
        <RejectDialog
          onClose={() => setRejecting(false)}
          onReject={async (reason) => {
            await reject.mutateAsync(reason);
          }}
        />
      )}
    </>
  );
}

function ApproveDialog({
  setsStatus,
  onClose,
  onApprove,
}: {
  /** The request names an asset this person may edit. */
  setsStatus: boolean;
  onClose: () => void;
  onApprove: (assetStatus: AssetStatus | null) => Promise<unknown>;
}) {
  const { t } = useTranslation("requests");
  const [status, setStatus] = useState<AssetStatus>("INSPECTION_SCHEDULED");
  const statusOptions = useAssetStatusOptions();
  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("dialogs.approveTitle")}
      submitLabel={t("actions.approve")}
      onSubmit={() => onApprove(setsStatus ? status : null)}
    >
      {setsStatus ? (
        <Select
          label={t("dialogs.assetStatus")}
          allowDeselect={false}
          data={statusOptions}
          value={status}
          onChange={(v) => setStatus((v ?? status) as AssetStatus)}
        />
      ) : (
        <Text>{t("dialogs.approveHint")}</Text>
      )}
    </FormModal>
  );
}

function RejectDialog({ onClose, onReject }: { onClose: () => void; onReject: (reason: string) => Promise<unknown> }) {
  const { t } = useTranslation("requests");
  const [reason, setReason] = useState("");
  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("dialogs.rejectTitle")}
      submitLabel={t("actions.reject")}
      onSubmit={() => onReject(reason.trim())}
    >
      <Textarea
        label={t("dialogs.reason")}
        required
        autosize
        minRows={3}
        value={reason}
        onChange={(e) => setReason(e.currentTarget.value)}
      />
    </FormModal>
  );
}
