import { Anchor, Button, Group, SimpleGrid, Stack, Table, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Check, Download, Pencil, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { api, send } from "../../api/client";
import { saveAs } from "../../lib/download";
import { useGet, useRemove, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { LinkedWorkOrders } from "../../components/RelatedOrders";
import { CustomFieldList } from "../../components/CustomFields";
import { Field } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { Failed, Loading } from "../../components/States";
import { formatDate, formatDay, formatMoney, formatNumber } from "../../lib/format";
import { PermissionEntity } from "../../app/permissions";
import StatusBadge from "./StatusBadge";
import { canDeleteOrder, canEditOrder, type PORow } from "./types";
import { notifyError } from "../../lib/notify";

export default function PurchaseOrderPage() {
  const { t } = useTranslation("purchase-orders");
  const { t: tc } = useTranslation("common");
  const { id } = useParams();
  const poId = Number(id);
  const navigate = useNavigate();
  const auth = useAuth();
  const { canEditOther, canView } = auth;
  // The server answers respond only to editOtherPermissions, not to the creator.
  const canRespond = canEditOther(PermissionEntity.PURCHASE_ORDERS);

  const po = useGet<PORow>(`purchase-orders/${poId}`);
  const [downloading, setDownloading] = useState(false);
  const downloadPdf = async () => {
    setDownloading(true);
    try {
      saveAs(await (await send("GET", `purchase-orders/${poId}/pdf`)).blob(), `purchase-order-${poId}.pdf`);
    } catch (error) {
      notifyError(error);
    } finally {
      setDownloading(false);
    }
  };
  const remove = useRemove("purchase-orders");
  // Approving adds the lines to stock, so the parts list refreshes too.
  const respond = useWrite(
    ({ approved, revision }: { approved: boolean; revision: string }) =>
      api.patch<PORow>(`purchase-orders/${poId}/respond?approved=${approved}&revision=${revision}`),
    "purchase-orders",
    "parts",
  );

  if (po.isError && !po.data) return <Failed error={po.error} onRetry={() => void po.refetch()} />;
  if (!po.data) return <Loading />;
  const p = po.data;
  const total = p.partQuantities.reduce((sum, l) => sum + l.quantity * l.part.cost, 0);

  const answer = (approved: boolean) =>
    respond.mutate({ approved, revision: p.revision }, {
      onSuccess: () => notifications.show({ color: "green", message: t(approved ? "approved" : "rejected") }),
      onError: (error) => {
        notifyError(error);
        // It may have changed since it was opened.
        void po.refetch();
      },
    });

  return (
    <Stack>
      <PageHeader
        title={p.name}
        back="/purchase-orders"
        actions={
          <>
            <Button variant="light" loading={downloading} leftSection={<Download aria-hidden size={16} />} onClick={() => void downloadPdf()}>
              {t("downloadPdf")}
            </Button>
            {canEditOrder(auth, p) && (
              <Button component={Link} to={`/purchase-orders/${p.id}/edit`} leftSection={<Pencil aria-hidden size={16} />}>
                {tc("actions.edit")}
              </Button>
            )}
            {canDeleteOrder(auth, p) && (
              <ConfirmButton onConfirm={() => remove.mutateAsync(p.id).then(() => navigate("/purchase-orders"))} />
            )}
          </>
        }
      />
      <Group>
        <StatusBadge status={p.status} />
      </Group>
      {p.status === "PENDING" && canRespond && (
        <Group>
          <Button
            color="red"
            variant="outline"
            leftSection={<X aria-hidden size={16} />}
            loading={respond.isPending && !respond.variables.approved}
            onClick={() => answer(false)}
          >
            {t("reject")}
          </Button>
          <Button
            leftSection={<Check aria-hidden size={16} />}
            loading={respond.isPending && respond.variables.approved}
            onClick={() => answer(true)}
          >
            {t("approve")}
          </Button>
        </Group>
      )}

      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Field label={t("vendor")}>
          {p.vendor && (
            <Anchor component={Link} to={`/vendors/${p.vendor.id}`}>
              {p.vendor.companyName}
            </Anchor>
          )}
        </Field>
        <Field label={t("category")}>{p.category?.name}</Field>
        <Field label={t("dueDate")}>{formatDay(p.shippingDueDate)}</Field>
        <Field label={t("createdAt")}>{formatDate(p.createdAt)}</Field>
        <Field label={t("shipCompany")}>{p.shippingCompanyName}</Field>
        <Field label={t("shipTo")}>{p.shippingShipToName}</Field>
        <Field label={t("address")}>{p.shippingAddress}</Field>
        <Field label={t("city")}>{p.shippingCity}</Field>
        <Field label={t("state")}>{p.shippingState}</Field>
        <Field label={t("zip")}>{p.shippingZipCode}</Field>
        <Field label={t("phone")}>{p.shippingPhone}</Field>
        <Field label={t("fax")}>{p.shippingFax}</Field>
        <Field label={t("shippingDetail")}>{p.shippingAdditionalDetail}</Field>
        <Field label={t("poDate")}>{formatDay(p.additionalInfoDate)}</Field>
        <Field label={t("requisitioner")}>{p.additionalInfoRequisitionedName}</Field>
        <Field label={t("shippingMethod")}>{p.additionalInfoShippingOrderCategory}</Field>
        <Field label={t("terms")}>{p.additionalInfoTerm}</Field>
        <Field label={t("notes")}>{p.additionalInfoNotes}</Field>
        <CustomFieldList values={p.customFieldValues} />
      </SimpleGrid>

      <Text fw={600}>{t("parts")}</Text>
      <Table.ScrollContainer minWidth={360}>
        <Table verticalSpacing="sm" horizontalSpacing="md">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("part")}</Table.Th>
              <Table.Th>{t("quantity")}</Table.Th>
              <Table.Th>{t("unitCost")}</Table.Th>
              <Table.Th>{t("lineTotal")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {p.partQuantities.map((l) => (
              <Table.Tr key={l.id}>
                <Table.Td>
                  <Anchor component={Link} to={`/parts/${l.part.id}`}>
                    {l.part.name}
                  </Anchor>
                </Table.Td>
                <Table.Td>{[formatNumber(l.quantity), l.part.unit].filter(Boolean).join(" ")}</Table.Td>
                <Table.Td>{formatMoney(l.part.cost)}</Table.Td>
                <Table.Td>{formatMoney(l.quantity * l.part.cost)}</Table.Td>
              </Table.Tr>
            ))}
            <Table.Tr>
              <Table.Td colSpan={3} ta="right" fw={600}>
                {t("total")}
              </Table.Td>
              <Table.Td fw={600}>{formatMoney(total)}</Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {canView(PermissionEntity.WORK_ORDERS) && <LinkedWorkOrders orderId={p.id} canAdd={p.status === "PENDING" && canEditOrder(auth, p)} />}
    </Stack>
  );
}
