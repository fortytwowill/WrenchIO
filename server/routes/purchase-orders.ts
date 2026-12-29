import { settingsManagers, limitedAdmins, mailRecipients } from "../services/audience.ts";
import { zName, zRef, zDate, zShort, zCustomValues, complete } from "../lib/inputs.ts";
import { and, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db, currency, part, partQuantity, purchaseOrder, purchaseOrderCategory, vendor } from "../db/index.ts";
import { customFieldValuesByOwner, setCustomFieldValues } from "../services/custom-fields.ts";
import { appLinks } from "../lib/app-links.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { sendMail } from "../lib/emails.ts";
import { ApprovalStatus } from "../lib/enums.ts";
import { conflict, HttpError } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { notify } from "../lib/notifications.ts";
import { canView, must, mustViewList } from "../services/inventory.ts";
import { can, canEdit, assertCanDelete } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchRows } from "../lib/search.ts";
import { assertPickable, assertRefs, findOwned, inCompany, assertSettingsRefs } from "../lib/tenant.ts";
import { runWorkflows } from "../services/workflows.ts";
import { decidePurchaseOrder, emitPurchaseOrderWebhook, isApproved, lockPurchaseOrder, showPurchaseOrders, strings, type StringField, orderLines, saveOrderLines, orderRevision } from "../services/purchase-orders.ts";
import { cleanText } from "../services/sanitize.ts";
import { purchaseOrderPdf } from "../services/purchase-order-report.ts";
import { requireClient } from "../auth/require-actor.ts";
import { afterCommit } from "../lib/after-commit.ts";

export const router = Router();
const ENTITY = "PURCHASE_ORDERS";


const orderBody = z.object({
  name: zName,
  category: zRef,
  vendor: zRef,
  shippingDueDate: zDate,
  additionalInfoDate: zDate,
  customFields: zCustomValues,
  ...(Object.fromEntries(strings.map((s) => [s, zShort])) as Record<StringField, typeof zShort>),
});
type OrderBody = z.infer<typeof orderBody>;
/** An order and its lines are saved together, so a workflow that approves it finds them. */
const withLines = orderBody.extend({ partQuantities: orderLines.nullish() });

const columns = (input: Partial<OrderBody>) => ({
  name: cleanText(input.name),
  categoryId: input.category,
  vendorId: input.vendor,
  shippingDueDate: input.shippingDueDate,
  additionalInfoDate: input.additionalInfoDate,
  ...(Object.fromEntries(strings.map((s) => [s, cleanText(input[s])])) as Record<StringField, string | null | undefined>),
});

async function checkRefs(input: Partial<z.infer<typeof withLines>>, currentVendor: number | null = null): Promise<void> {
  await assertRefs(vendor, "vendor", input.vendor);
  await assertPickable(vendor, input.vendor, [currentVendor]);
  await assertSettingsRefs(purchaseOrderCategory, "category", input.category);
  await assertRefs(part, "partQuantities", (input.partQuantities ?? []).map((l) => l.part));
}

const showOne = async (row: typeof purchaseOrder.$inferSelect) => (await showPurchaseOrders([row]))[0]!;

const fields: SearchFields = {
  id: purchaseOrder.id,
  name: purchaseOrder.name,
  status: { column: purchaseOrder.status, enum: ApprovalStatus },
  category: purchaseOrder.categoryId,
  "category.id": purchaseOrder.categoryId,
  vendor: purchaseOrder.vendorId,
  "vendor.id": purchaseOrder.vendorId,
  shippingDueDate: purchaseOrder.shippingDueDate,
  additionalInfoDate: purchaseOrder.additionalInfoDate,
  createdBy: purchaseOrder.createdBy,
  createdAt: purchaseOrder.createdAt,
  updatedAt: purchaseOrder.updatedAt,
  ...Object.fromEntries(strings.map((s) => [s, purchaseOrder[s]])),
};

router.post("/purchase-orders/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  mustViewList(ENTITY);
  const own = can("viewOther", ENTITY) ? undefined : eq(purchaseOrder.createdBy, actor().id);
  res.json(await searchRows(purchaseOrder, fields, criteria, and(inCompany(purchaseOrder), own), showPurchaseOrders));
});

router.get("/purchase-orders/:id", async (req, res) => {
  const row = await findOwned(purchaseOrder, intParam(req));
  must(canView(ENTITY, row.createdBy));
  res.json(await showOne(row));
});

router.get("/purchase-orders/:id/pdf", requireClient, async (req, res) => {
  const id = intParam(req);
  const pdf = await purchaseOrderPdf(id);
  res.type("application/pdf").set("Content-Disposition", `attachment; filename="purchase-order-${id}.pdf"`).send(pdf);
});

/** Tells administrators that an order is waiting; e-mails those who asked for it. */
async function announce(order: {
  id: number;
  name: string;
  partQuantities: { quantity: number; part: { cost: number } }[];
}): Promise<void> {
  const who = actor();
  const userIds = [...(await settingsManagers(who.companyId)), ...(await limitedAdmins(who.companyId))];
  const cost = order.partQuantities.reduce((sum, l) => sum + l.quantity * l.part.cost, 0);
  const [money] = await db
    .select({ code: currency.code })
    .from(currency)
    .where(eq(currency.id, who.preferences.currencyId!));
  const params = { name: order.name, cost, currency: money?.code ?? "" };
  await notify({
    userIds,
    type: "PURCHASE_ORDER",
    resourceId: order.id,
    messageKey: "newPurchaseOrder",
    params,
  });
  await sendMail({
    to: await mailRecipients(userIds, "purchaseOrders"),
    subjectKey: "email.newPurchaseOrderSubject",
    template: "new-purchase-order",
    params: { ...params, purchaseOrderLink: appLinks.purchaseOrder(order.id) },
    locale: who.locale,
  });
}

router.post("/purchase-orders", requireClient, async (req, res) => {
  const { partQuantities, approve, ...input } = body(req, withLines.extend({ approve: z.boolean().optional() }));
  must(can("create", ENTITY) && (!approve || can("editOther", ENTITY)));
  await checkRefs({ ...input, partQuantities });
  // New orders always start pending: a client-sent status would skip approval and the stock update.
  const { id, decided } = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(purchaseOrder)
      .values({
        ...complete(columns(input)),
        status: ApprovalStatus.indexOf("PENDING"),
        companyId: actor().companyId,
        isDemo: false,
        ...createdByActor(),
      })
      .returning();
    await saveOrderLines(tx, created!, partQuantities ?? []);
    await setCustomFieldValues("PURCHASE_REQUEST", "purchaseOrderId", created!.id, input.customFields, tx);
    return { id: created!.id, decided: approve ? await decidePurchaseOrder(tx, created!, true) : [] };
  });
  // Before the workflows, so their change events follow it.
  await afterCommit([
    () => emitPurchaseOrderWebhook("NEW_PURCHASE_ORDER", id),
    ...decided,
    () => runWorkflows("PURCHASE_ORDER_CREATED", actor().companyId, id),
    async () => announce(await showOne(await findOwned(purchaseOrder, id))),
  ]);
  res.json(await showOne(await findOwned(purchaseOrder, id)));
});

router.patch("/purchase-orders/:id/respond", requireClient, async (req, res) => {
  const id = intParam(req);
  const approved = z.enum(["true", "false"]).parse(req.query.approved) === "true";
  const revision = z.string().optional().parse(req.query.revision);
  await findOwned(purchaseOrder, id);
  must(can("editOther", ENTITY));
  const effects = await db.transaction(async (tx) => {
    // The lock stops two approvals from both adding the stock.
    const order = await lockPurchaseOrder(tx, id);
    if (isApproved(order)) throw new HttpError(406, "inventory.alreadyApproved");
    if (revision !== undefined) {
      const lines = await tx.select().from(partQuantity).where(eq(partQuantity.purchaseOrderId, id)).orderBy(partQuantity.id);
      const custom = (await customFieldValuesByOwner("purchaseOrderId", [id], tx)).get(id) ?? [];
      if (orderRevision(order, lines, custom) !== revision) throw conflict("inventory.orderChanged");
    }
    return decidePurchaseOrder(tx, order, approved);
  });
  await afterCommit(effects);
  res.json(await showOne(await findOwned(purchaseOrder, id)));
});

router.patch("/purchase-orders/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const { partQuantities, ...input } = patchBody(req, withLines);
  const existing = await findOwned(purchaseOrder, id);
  must(canEdit(ENTITY, existing.createdBy));
  await checkRefs({ ...input, partQuantities }, existing.vendorId);
  await db.transaction(async (tx) => {
    // After approval, only someone who could have approved the new terms changes them.
    const order = await lockPurchaseOrder(tx, id);
    if (isApproved(order) && !can("editOther", ENTITY)) throw new HttpError(406, "inventory.approvedOrderLocked");
    await tx
      .update(purchaseOrder)
      .set({ ...columns(input), ...updatedByActor() })
      .where(eq(purchaseOrder.id, id));
    if (partQuantities) await saveOrderLines(tx, order, partQuantities);
    await setCustomFieldValues("PURCHASE_REQUEST", "purchaseOrderId", id, input.customFields, tx);
  });
  await afterCommit([
    () => emitPurchaseOrderWebhook("PURCHASE_ORDER_CHANGE", id),
    () => runWorkflows("PURCHASE_ORDER_UPDATED", actor().companyId, id),
  ]);
  res.json(await showOne(await findOwned(purchaseOrder, id)));
});

router.delete("/purchase-orders/:id", requireClient, async (req, res) => {
  const row = await findOwned(purchaseOrder, intParam(req));
  assertCanDelete(ENTITY, row.createdBy);
  await db.transaction(async (tx) => {
    // After approval, having created it is not enough: it is the record of the stock it added.
    const order = await lockPurchaseOrder(tx, row.id);
    if (isApproved(order) && !can("editOther", ENTITY) && !can("deleteOther", ENTITY)) throw new HttpError(406, "inventory.approvedOrderLocked");
    await tx.delete(purchaseOrder).where(eq(purchaseOrder.id, row.id));
  });
  res.json(ok("Deleted successfully"));
});
