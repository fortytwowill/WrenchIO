import { and, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import {
  db,
  currency,
  ownUser,
  partQuantity,
  purchaseOrder,
  purchaseOrderCategory,
  role,
  roleViewPermissions,
  userSettings,
  vendor,
} from "../db/index.ts";
import { config } from "../config.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds, named, vendorMini } from "../lib/dto.ts";
import { sendMail } from "../lib/emails.ts";
import { ApprovalStatus, enumName, PermissionEntity, RoleCode } from "../lib/enums.ts";
import { badRequest, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { notify } from "../lib/notifications.ts";
import { can } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchPage } from "../lib/search.ts";
import { assertPickable, assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { runWorkflows } from "../lib/workflows.ts";
import { canDelete, canEdit, canView, date, must, mustViewList, ref, requireClient, text } from "../services/inventory.ts";
import {
  type AfterCommit,
  afterCommit,
  lockPart,
  partQuantitiesShow,
  quantityChanged,
  setStock,
} from "../services/parts.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();
const ENTITY = "PURCHASE_ORDERS";
const APPROVED = ApprovalStatus.indexOf("APPROVED");

const strings = [
  "shippingAdditionalDetail",
  "shippingShipToName",
  "shippingCompanyName",
  "shippingAddress",
  "shippingCity",
  "shippingState",
  "shippingZipCode",
  "shippingPhone",
  "shippingFax",
  "additionalInfoRequisitionedName",
  "additionalInfoShippingOrderCategory",
  "additionalInfoTerm",
  "additionalInfoNotes",
] as const;
type StringField = (typeof strings)[number];

const orderBody = z.object({
  name: z.string(),
  category: ref,
  vendor: ref,
  shippingDueDate: date,
  additionalInfoDate: date,
  ...(Object.fromEntries(strings.map((s) => [s, text])) as Record<StringField, typeof text>),
});
type OrderBody = z.infer<typeof orderBody>;

const columns = (input: OrderBody) => ({
  name: cleanText(input.name),
  categoryId: input.category?.id ?? null,
  vendorId: input.vendor?.id ?? null,
  shippingDueDate: input.shippingDueDate,
  additionalInfoDate: input.additionalInfoDate,
  ...(Object.fromEntries(strings.map((s) => [s, cleanText(input[s])])) as Record<StringField, string | null>),
});

async function checkRefs(input: OrderBody, currentVendor: number | null = null): Promise<void> {
  await assertRefs(vendor, "vendor", input.vendor);
  await assertPickable(vendor, input.vendor, [currentVendor]);
  if (!input.category) return;
  const [found] = await db
    .select({ id: purchaseOrderCategory.id })
    .from(purchaseOrderCategory)
    .where(
      and(
        eq(purchaseOrderCategory.id, input.category.id),
        eq(purchaseOrderCategory.companySettingsId, actor().companySettings.id),
      ),
    );
  if (!found) throw badRequest("errors.invalidReference", { field: "category" });
}

type Row = typeof purchaseOrder.$inferSelect;

async function show(rows: Row[]) {
  if (!rows.length) return [];
  const [categories, vendors, lines] = await Promise.all([
    byIds(purchaseOrderCategory, rows.map((r) => r.categoryId)),
    byIds(vendor, rows.map((r) => r.vendorId)),
    db
      .select()
      .from(partQuantity)
      .where(inArray(partQuantity.purchaseOrderId, rows.map((r) => r.id)))
      .orderBy(partQuantity.id),
  ]);
  const shown = await partQuantitiesShow(lines);
  return rows.map((r) => ({
    ...auditFields(r),
    status: enumName(ApprovalStatus, r.status),
    name: r.name,
    category: r.categoryId ? named(categories.get(r.categoryId)) : null,
    shippingDueDate: r.shippingDueDate,
    ...(Object.fromEntries(strings.map((s) => [s, r[s]])) as Record<StringField, string | null>),
    additionalInfoDate: r.additionalInfoDate,
    vendor: r.vendorId ? vendorMini(vendors.get(r.vendorId)) : null,
    partQuantities: shown.filter((_, i) => lines[i]!.purchaseOrderId === r.id),
  }));
}

const showOne = async (row: Row) => (await show([row]))[0]!;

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
  const found = await searchPage(purchaseOrder, fields, criteria, and(inCompany(purchaseOrder), own));
  const byId = await byIds(purchaseOrder, found.content);
  res.json({ ...found, content: await show(found.content.map((id) => byId.get(id)!)) });
});

router.get("/purchase-orders/:id", async (req, res) => {
  const row = await findOwned(purchaseOrder, intParam(req));
  must(canView(ENTITY, row.createdBy));
  res.json(await showOne(row));
});

/** Tells administrators that an order is waiting; e-mails those who asked for it. */
async function announce(order: {
  id: number;
  name: string;
  partQuantities: { quantity: number; part: { cost: number } }[];
}): Promise<void> {
  const who = actor();
  const rows = await db
    .select({
      id: ownUser.id,
      email: ownUser.email,
      code: role.code,
      wantsMail: userSettings.emailUpdatesForPurchaseOrders,
      settings: roleViewPermissions.viewPermissions,
    })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .leftJoin(userSettings, eq(userSettings.id, ownUser.userSettingsId))
    .leftJoin(
      roleViewPermissions,
      and(
        eq(roleViewPermissions.roleId, role.id),
        eq(roleViewPermissions.viewPermissions, PermissionEntity.indexOf("SETTINGS")),
      ),
    )
    .where(and(eq(ownUser.companyId, who.companyId), eq(ownUser.enabled, true)));
  const users = rows.filter((u) => u.settings !== null || u.code === RoleCode.indexOf("LIMITED_ADMIN"));
  if (!users.length) return;
  const cost = order.partQuantities.reduce((sum, l) => sum + l.quantity * l.part.cost, 0);
  const [money] = await db
    .select({ code: currency.code })
    .from(currency)
    .where(eq(currency.id, who.preferences.currencyId!));
  const params = { name: order.name, cost, currency: money?.code ?? "" };
  await notify({
    userIds: users.map((u) => u.id),
    type: "PURCHASE_ORDER",
    resourceId: order.id,
    messageKey: "newPurchaseOrder",
    params,
  });
  const to = users.filter((u) => u.wantsMail).map((u) => u.email);
  if (to.length)
    await sendMail({
      to,
      subjectKey: "email.newPurchaseOrderSubject",
      template: "new-purchase-order",
      params: { ...params, purchaseOrderLink: `${config.APP_URL}/purchase-orders/${order.id}` },
      locale: who.locale,
    });
}

router.post("/purchase-orders", requireClient, async (req, res) => {
  const input = body(req, orderBody);
  must(can("create", ENTITY));
  await checkRefs(input);
  // New orders always start pending: a client-sent status would skip approval and the stock update.
  const [created] = await db
    .insert(purchaseOrder)
    .values({
      ...columns(input),
      status: ApprovalStatus.indexOf("PENDING"),
      companyId: actor().companyId,
      isDemo: false,
      ...createdByActor(),
    })
    .returning();
  const id = created!.id;
  await afterCommit([() => runWorkflows("PURCHASE_ORDER_CREATED", actor().companyId, id)]);
  const result = await showOne(await findOwned(purchaseOrder, id));
  await afterCommit([() => announce(result)]);
  res.json(result);
});

router.patch("/purchase-orders/:id/respond", requireClient, async (req, res) => {
  const id = intParam(req);
  const approved = z.enum(["true", "false"]).parse(req.query.approved) === "true";
  await findOwned(purchaseOrder, id);
  must(can("editOther", ENTITY));
  const effects = await db.transaction(async (tx) => {
    // The lock stops two approvals from both adding the stock.
    const [order] = await tx.select().from(purchaseOrder).where(eq(purchaseOrder.id, id)).for("update");
    if (!order) throw notFound();
    if (order.status === APPROVED) throw new HttpError(406, "inventory.alreadyApproved");
    const after: AfterCommit[] = [];
    if (approved) {
      const lines = await tx
        .select()
        .from(partQuantity)
        .where(eq(partQuantity.purchaseOrderId, id))
        .orderBy(partQuantity.partId);
      for (const line of lines) {
        const before = await lockPart(tx, line.partId);
        const updated = await setStock(tx, before, before.quantity + line.quantity);
        after.push(
          quantityChanged(updated, before.quantity, {
            changedAmount: line.quantity,
            purchaseOrderId: id,
            purchaseOrderName: order.name,
            partQuantityId: line.id,
          }),
        );
      }
    }
    await tx
      .update(purchaseOrder)
      .set({ status: ApprovalStatus.indexOf(approved ? "APPROVED" : "REJECTED"), ...updatedByActor() })
      .where(eq(purchaseOrder.id, id));
    return after;
  });
  await afterCommit(effects);
  res.json(await showOne(await findOwned(purchaseOrder, id)));
});

router.patch("/purchase-orders/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const input = body(req, orderBody);
  const existing = await findOwned(purchaseOrder, id);
  must(canEdit(ENTITY, existing.createdBy));
  await checkRefs(input, existing.vendorId);
  await db
    .update(purchaseOrder)
    .set({ ...columns(input), ...updatedByActor() })
    .where(eq(purchaseOrder.id, id));
  await afterCommit([() => runWorkflows("PURCHASE_ORDER_UPDATED", actor().companyId, id)]);
  res.json(await showOne(await findOwned(purchaseOrder, id)));
});

router.delete("/purchase-orders/:id", requireClient, async (req, res) => {
  const row = await findOwned(purchaseOrder, intParam(req));
  must(canDelete(ENTITY, row.createdBy));
  await db.delete(purchaseOrder).where(eq(purchaseOrder.id, row.id));
  res.json(ok("Deleted successfully"));
});
