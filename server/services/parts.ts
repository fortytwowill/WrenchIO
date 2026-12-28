/**
 * Stock of parts. Every change locks the part row inside the caller's transaction; what must only
 * happen once the change is committed (alerts, mail, webhooks) is returned as an `AfterCommit`.
 */
import { and, desc, eq, inArray, ne, type SQL, or, sql } from "drizzle-orm";
import {
  db,
  type Tx,
  customer,
  file,
  part,
  partCategory,
  partQuantity,
  partTransaction,
  tPartCustomerAssociations,
  tPartFileAssociations,
  tPartTeamAssociations,
  tPartUserAssociations,
  tPartVendorAssociations,
  tTeamUserAssociations,
  vendor,
} from "../db/index.ts";
import { appLinks } from "../lib/app-links.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds, customerMini, fileShow, fileThumbnail, named, vendorMini, userMinis, partMini } from "../lib/dto.ts";
import { sendMail } from "../lib/emails.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";
import { cleanText } from "./sanitize.ts";
import { type Link, linked, teamUsers, teamMinis, pick } from "./links.ts";
import { type AfterCommit, afterCommit } from "../lib/after-commit.ts";
import { settingsManagers, mailRecipients } from "./audience.ts";
import { must, canView } from "./inventory.ts";
import { findOwned } from "../lib/tenant.ts";
import { can } from "../lib/permissions.ts";

export type PartRow = typeof part.$inferSelect;
export interface StockWorkOrder {
  id: number;
  title: string | null;
}

export const partLinks = {
  assignedTo: { table: tPartUserAssociations, owner: "idPart", ref: "idUser" },
  teams: { table: tPartTeamAssociations, owner: "idPart", ref: "idTeam" },
  vendors: { table: tPartVendorAssociations, owner: "idPart", ref: "idVendor" },
  customers: { table: tPartCustomerAssociations, owner: "idPart", ref: "idCustomer" },
  files: { table: tPartFileAssociations, owner: "idPart", ref: "idFile" },
} satisfies Record<string, Link>;

/** Users linked to each part, directly or through a team (Java `Part.getUsers`). */
export async function partUserIds(partIds: number[], tx: Tx | typeof db = db): Promise<Map<number, number[]>> {
  const [direct, teams] = await Promise.all([linked(partLinks.assignedTo, partIds, tx), linked(partLinks.teams, partIds, tx)]);
  const members = await linked(teamUsers, [...teams.values()].flat(), tx);
  return new Map(
    partIds.map((id) => [id, [...new Set([...(direct.get(id) ?? []), ...(teams.get(id) ?? []).flatMap((team) => members.get(team) ?? [])])]]),
  );
}

/** Java `PartShowDTO`, for several parts in a fixed number of queries. */
export async function partsShow(rows: PartRow[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [assigned, teamIds, customerIds, vendorIds, fileIds, customValues] = await Promise.all([
    linked(partLinks.assignedTo, ids),
    linked(partLinks.teams, ids),
    linked(partLinks.customers, ids),
    linked(partLinks.vendors, ids),
    linked(partLinks.files, ids),
    customFieldValuesByOwner("partId", ids),
  ]);
  const all = (map: Map<number, number[]>) => [...map.values()].flat();
  const [categories, teams, customers, vendors, users, files] = await Promise.all([
    byIds(partCategory, rows.map((r) => r.categoryId)),
    teamMinis(all(teamIds)),
    byIds(customer, all(customerIds)),
    byIds(vendor, all(vendorIds)),
    userMinis(all(assigned)),
    byIds(file, [...rows.map((r) => r.imageId), ...all(fileIds)]),
  ]);
  return rows.map((r) => ({
    ...auditFields(r),
    name: r.name,
    cost: r.cost,
    category: named(categories.get(r.categoryId ?? 0)),
    nonStock: r.nonStock,
    barcode: r.barcode,
    description: r.description,
    quantity: r.quantity,
    additionalInfos: r.additionalInfos,
    area: r.area,
    minQuantity: r.minQuantity,
    location: null,
    image: fileThumbnail(files.get(r.imageId ?? 0)),
    assignedTo: pick(users, assigned.get(r.id)),
    files: pick(files, fileIds.get(r.id)).map(fileShow),
    customers: pick(customers, customerIds.get(r.id)).map(customerMini),
    vendors: pick(vendors, vendorIds.get(r.id)).map(vendorMini),
    teams: pick(teams, teamIds.get(r.id)),
    unit: r.unit,
    customFieldValues: customValues.get(r.id) ?? [],
  }));
}

export const partShow = async (row: PartRow) => (await partsShow([row]))[0]!;

/** `viewablePart` for lists: own, assigned user, or a member of an assigned team. */
export function visibleParts(): SQL | undefined {
  must(can("view", "PARTS_AND_MULTIPARTS"));
  if (can("viewOther", "PARTS_AND_MULTIPARTS")) return undefined;
  const me = actor().id;
  const myTeams = db.select({ id: tTeamUserAssociations.idTeam }).from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idUser, me));
  return or(
    eq(part.createdBy, me),
    inArray(part.id, db.select({ id: tPartUserAssociations.idPart }).from(tPartUserAssociations).where(eq(tPartUserAssociations.idUser, me))),
    inArray(part.id, db.select({ id: tPartTeamAssociations.idPart }).from(tPartTeamAssociations).where(inArray(tPartTeamAssociations.idTeam, myTeams))),
  );
}

/**
 * Parts named by a pick list or another record: in full where the actor may open the part, else only the
 * id and name, which a form needs to keep the link.
 */
export async function readableParts(rows: Parameters<typeof partMini>[0][]) {
  const mine = can("view", "PARTS_AND_MULTIPARTS") ? visibleParts() : sql`false`;
  const open = mine && rows.length ? await db.select({ id: part.id }).from(part).where(and(inArray(part.id, rows.map((r) => r.id)), mine)) : rows;
  const ids = new Set(open.map((r) => r.id));
  return rows.map((r) => (ids.has(r.id) ? partMini(r) : { id: r.id, name: r.name }));
}

/** Its creator and the people it is assigned to may edit it too, while they may view parts. */
export function canEditPart(row: PartRow, users: number[]): boolean {
  if (can("editOther", "PARTS_AND_MULTIPARTS")) return true;
  return can("view", "PARTS_AND_MULTIPARTS") && (row.createdBy === actor().id || users.includes(actor().id));
}

/** The part, if the actor may see it: 404 when missing, 403 otherwise. */
export async function viewablePart(id: number): Promise<PartRow> {
  const row = await findOwned(part, id);
  if (!canView("PARTS_AND_MULTIPARTS", row.createdBy)) {
    const users = await partUserIds([id]);
    // Assignment only widens "everyone's records"; the view permission is still required.
    must(can("view", "PARTS_AND_MULTIPARTS") && (users.get(id)?.includes(actor().id) ?? false));
  }
  return row;
}

export async function lockPart(tx: Tx, id: number): Promise<PartRow> {
  const [row] = await tx.select().from(part).where(eq(part.id, id)).for("update");
  if (!row) throw notFound();
  return row;
}

export async function setStock(tx: Tx, row: PartRow, quantity: number): Promise<PartRow> {
  const [updated] = await tx
    .update(part)
    .set({ quantity, version: row.version + 1, ...updatedByActor() })
    .where(eq(part.id, row.id))
    .returning();
  return updated!;
}

/** `PART_QUANTITY_CHANGED`, with the extra entries naming what caused the change. */
export function quantityChanged(
  row: PartRow,
  previousQuantity: number,
  cause: Record<string, unknown> = {},
): AfterCommit {
  return async () =>
    emitWebhook(
      row.companyId,
      "PART_QUANTITY_CHANGED",
      {
        partId: row.id,
        partName: row.name,
        previousQuantity,
        newQuantity: row.quantity,
        changedAmount: row.quantity - previousQuantity,
        ...cause,
      },
      { serialize: await partShow(row), changedFields: ["QUANTITY"] },
    );
}

async function lowStockAlert(tx: Tx, row: PartRow): Promise<AfterCommit> {
  const assigned = (await linked(partLinks.assignedTo, [row.id], tx)).get(row.id) ?? [];
  const userIds = [...new Set([...(await settingsManagers(row.companyId, tx)), ...assigned])];
  const who = actor();

  return async () => {
    // The person who used the part gets the in-app notice; only managers and assignees are mailed.
    await notify({
      userIds: [...userIds, who.id],
      includeActor: true,
      type: "PART",
      resourceId: row.id,
      messageKey: "lowStock",
      params: { name: row.name },
    });
    await sendMail({
      to: await mailRecipients(userIds),
      subjectKey: "email.lowStockSubject",
      template: "low-stock",
      params: { partName: row.name, partLink: appLinks.part(row.id) },
      locale: who.locale,
    });
  };
}

/**
 * Takes `quantity` out of stock for a work order; a negative `quantity` puts it back.
 * `deleteConsumption` removes the consumption record instead of reducing it (line removed).
 * Non-stock parts are not counted. Call the returned function after the transaction commits.
 */
export async function consumePart(
  tx: Tx,
  input: { partId: number; quantity: number; workOrder: StockWorkOrder; deleteConsumption?: boolean },
): Promise<AfterCommit> {
  const { partId, quantity, workOrder, deleteConsumption = false } = input;
  const before = await lockPart(tx, partId);
  if (before.nonStock || (quantity === 0 && !deleteConsumption)) return async () => {};
  if (before.quantity - quantity < 0) throw new HttpError(406, "inventory.notEnoughStock");
  const row = await setStock(tx, before, before.quantity - quantity);
  const effects: AfterCommit[] = [];

  if (quantity <= 0) {
    // What comes back may span several movements: undo the newest first, so none is left behind.
    const movements = await tx
      .select()
      .from(partTransaction)
      .where(and(eq(partTransaction.workOrderId, workOrder.id), eq(partTransaction.partId, partId)))
      .orderBy(desc(partTransaction.createdAt), desc(partTransaction.id));
    let back = -quantity;
    for (const movement of movements) {
      if (back <= 0) break;
      if (movement.quantity <= back) await tx.delete(partTransaction).where(eq(partTransaction.id, movement.id));
      else
        await tx
          .update(partTransaction)
          .set({ quantity: movement.quantity - back, ...updatedByActor() })
          .where(eq(partTransaction.id, movement.id));
      back -= movement.quantity;
    }
  } else {
    if (row.quantity < row.minQuantity) effects.push(await lowStockAlert(tx, row));
    await tx
      .insert(partTransaction)
      .values({ companyId: row.companyId, partId, workOrderId: workOrder.id, quantity, ...createdByActor() });
  }
  effects.push(quantityChanged(row, before.quantity, { workOrderId: workOrder.id, workOrderTitle: workOrder.title }));
  return () => afterCommit(effects);
}

/** Adds stock and records it as a negative consumption. */
export async function restockPart(tx: Tx, partId: number, quantity: number, description: string | null): Promise<AfterCommit> {
  const before = await lockPart(tx, partId);
  if (before.nonStock) return async () => {};
  const row = await setStock(tx, before, before.quantity + quantity);
  await tx.insert(partTransaction).values({
    companyId: row.companyId,
    partId,
    quantity: -quantity,
    description: cleanText(description),
    ...createdByActor(),
  });
  return row.quantity === before.quantity ? async () => {} : quantityChanged(row, before.quantity);
}

export type PartQuantityRow = typeof partQuantity.$inferSelect;

/** Java `PartQuantityShowDTO`. */
export async function partQuantitiesShow(rows: PartQuantityRow[]) {
  const parts = await byIds(part, rows.map((r) => r.partId));
  return rows.map((r) => ({ ...auditFields(r), quantity: r.quantity, part: partMini(parts.get(r.partId)!) }));
}

/** Part lines of several work orders, each tagged with its `workOrderId`. Cost = part.cost × quantity. */
export async function workOrderPartQuantities(workOrderIds: number[]) {
  if (!workOrderIds.length) return [];
  const rows = await db
    .select()
    .from(partQuantity)
    .where(inArray(partQuantity.workOrderId, workOrderIds))
    .orderBy(partQuantity.id);
  const shown = await partQuantitiesShow(rows);
  return shown.map((line, i) => ({ ...line, workOrderId: rows[i]!.workOrderId! }));
}

/** Another part of the company already carrying this barcode? */
export async function assertFreeBarcode(barcode: string | null | undefined, exceptId?: number): Promise<void> {
  if (barcode == null) return;
  const where = [eq(part.companyId, actor().companyId), eq(part.barcode, barcode)];
  if (exceptId !== undefined) where.push(ne(part.id, exceptId));
  const [taken] = await db.select({ id: part.id }).from(part).where(and(...where)).limit(1);
  if (taken) throw new HttpError(406, "inventory.barcodeExists");
}
