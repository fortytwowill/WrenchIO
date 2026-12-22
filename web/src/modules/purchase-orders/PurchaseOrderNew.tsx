// New purchase order: header, then its part lines, then optional approval.
// Three requests, in that order: the header, the lines, and approval if asked.
import { ActionIcon, Alert, Button, Group, NumberInput, SimpleGrid, Stack, Switch, Text, Textarea, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Plus, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { EntitySelect } from "../../components/EntitySelect";
import { PageHeader } from "../../components/PageHeader";
import { PermissionEntity } from "../../models/owns/role";
import { emptyPO, lineBody, poBody, type LineDraft, type PODraft } from "./body";
import { errorText, num, type PORow } from "./types";

export default function PurchaseOrderNew() {
  const { t } = useTranslation("purchase-orders");
  const { t: tc } = useTranslation("common");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { canCreate, user } = useAuth();
  const canApprove = !!user?.role.editOtherPermissions.includes(PermissionEntity.PURCHASE_ORDERS);

  const [d, setD] = useState<PODraft>(emptyPO);
  const [lines, setLines] = useState<LineDraft[]>([{ key: 1, part: null, quantity: 1 }]);
  const nextKey = useRef(2);
  const [approve, setApprove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof PODraft>(key: K, value: PODraft[K]) => setD((prev) => ({ ...prev, [key]: value }));
  const setLine = (key: number, patch: Partial<Pick<LineDraft, "part" | "quantity">>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // A line without a part or a positive quantity is dropped by flatMap, so any
    // mismatch in count means at least one line is invalid.
    const valid = lines.flatMap((l) => (l.part === null || !(l.quantity > 0) ? [] : [{ part: l.part, quantity: l.quantity }]));
    if (valid.length === 0 || valid.length !== lines.length) {
      setError(t("linesInvalid"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const po = await api.post<PORow>("purchase-orders", poBody(d));
      try {
        await api.patch(`part-quantities/purchase-order/${po.id}`, lineBody(valid));
      } catch (e) {
        notifications.show({ color: "red", autoClose: false, message: t("linesFailed", { message: errorText(e) }) });
        navigate(`/purchase-orders/${po.id}`);
        return;
      }
      if (approve) {
        try {
          await api.patch(`purchase-orders/${po.id}/respond?approved=true`);
        } catch (e) {
          notifications.show({ color: "red", autoClose: false, message: t("approveFailed", { message: errorText(e) }) });
        }
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["purchase-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["parts"] }),
      ]);
      navigate(`/purchase-orders/${po.id}`);
    } catch (e) {
      setError(errorText(e) || tc("state.error"));
    } finally {
      setBusy(false);
    }
  };

  if (!canCreate(PermissionEntity.PURCHASE_ORDERS)) {
    return (
      <Stack>
        <PageHeader title={t("newTitle")} back="/purchase-orders" />
        <Alert color="gray">{t("noAccess")}</Alert>
      </Stack>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)}>
      <Stack>
        <PageHeader title={t("newTitle")} back="/purchase-orders" />
        {error && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}

        <Text fw={600}>{t("details")}</Text>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label={t("name")} required value={d.name} onChange={(e) => set("name", e.currentTarget.value)} />
          <EntitySelect kind="purchaseOrderCategory" label={t("category")} value={d.category} onChange={(v) => set("category", v)} />
          <EntitySelect kind="vendor" label={t("vendor")} value={d.vendor} onChange={(v) => set("vendor", v)} />
          <TextInput
            label={t("dueDate")}
            type="date"
            value={d.shippingDueDate}
            onChange={(e) => set("shippingDueDate", e.currentTarget.value)}
          />
        </SimpleGrid>
        <Textarea
          label={t("shippingDetail")}
          autosize
          minRows={2}
          value={d.shippingAdditionalDetail}
          onChange={(e) => set("shippingAdditionalDetail", e.currentTarget.value)}
        />

        <Text fw={600}>{t("parts")}</Text>
        {lines.map((l) => (
          <Group key={l.key} align="flex-end" wrap="wrap">
            <EntitySelect
              kind="part"
              label={t("part")}
              value={l.part}
              onChange={(v) => setLine(l.key, { part: v })}
              style={{ flex: 1, minWidth: 180 }}
            />
            <NumberInput
              label={t("quantity")}
              min={0}
              value={l.quantity}
              onChange={(v) => setLine(l.key, { quantity: num(v) })}
              w={120}
            />
            <ActionIcon
              variant="subtle"
              color="red"
              size={44}
              aria-label={t("removeLine")}
              onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
            >
              <Trash2 aria-hidden size={18} />
            </ActionIcon>
          </Group>
        ))}
        <Button
          variant="default"
          w="fit-content"
          leftSection={<Plus aria-hidden size={16} />}
          onClick={() => {
            const key = nextKey.current++;
            setLines((ls) => [...ls, { key, part: null, quantity: 1 }]);
          }}
        >
          {t("addLine")}
        </Button>

        <Text fw={600}>{t("shipping")}</Text>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label={t("shipCompany")} value={d.shippingCompanyName} onChange={(e) => set("shippingCompanyName", e.currentTarget.value)} />
          <TextInput label={t("shipTo")} value={d.shippingShipToName} onChange={(e) => set("shippingShipToName", e.currentTarget.value)} />
          <TextInput label={t("address")} value={d.shippingAddress} onChange={(e) => set("shippingAddress", e.currentTarget.value)} />
          <TextInput label={t("city")} value={d.shippingCity} onChange={(e) => set("shippingCity", e.currentTarget.value)} />
          <TextInput label={t("state")} value={d.shippingState} onChange={(e) => set("shippingState", e.currentTarget.value)} />
          <TextInput label={t("zip")} value={d.shippingZipCode} onChange={(e) => set("shippingZipCode", e.currentTarget.value)} />
          <TextInput label={t("phone")} type="tel" value={d.shippingPhone} onChange={(e) => set("shippingPhone", e.currentTarget.value)} />
          <TextInput label={t("fax")} value={d.shippingFax} onChange={(e) => set("shippingFax", e.currentTarget.value)} />
        </SimpleGrid>

        <Text fw={600}>{t("additional")}</Text>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput type="date" label={t("poDate")} value={d.additionalInfoDate} onChange={(e) => set("additionalInfoDate", e.currentTarget.value)} />
          <TextInput label={t("requisitioner")} value={d.additionalInfoRequisitionedName} onChange={(e) => set("additionalInfoRequisitionedName", e.currentTarget.value)} />
          <TextInput label={t("shippingMethod")} value={d.additionalInfoShippingOrderCategory} onChange={(e) => set("additionalInfoShippingOrderCategory", e.currentTarget.value)} />
          <TextInput label={t("terms")} value={d.additionalInfoTerm} onChange={(e) => set("additionalInfoTerm", e.currentTarget.value)} />
        </SimpleGrid>
        <Textarea
          label={t("notes")}
          autosize
          minRows={2}
          value={d.additionalInfoNotes}
          onChange={(e) => set("additionalInfoNotes", e.currentTarget.value)}
        />

        {canApprove && (
          <Switch
            label={t("approveOnSubmit")}
            checked={approve}
            onChange={(e) => setApprove(e.currentTarget.checked)}
          />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={() => navigate("/purchase-orders")}>
            {tc("actions.cancel")}
          </Button>
          <Button type="submit" loading={busy}>
            {t("submit")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
