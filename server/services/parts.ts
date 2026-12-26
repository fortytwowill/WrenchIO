/**
 * Stock of parts. Every change locks the part row inside the caller's transaction; what must only
 * happen once the change is committed (alerts, mail, webhooks) is returned as an `AfterCommit`.
 */
import { and, desc, eq, inArray, ne, notInArray } from "drizzle-orm";
import {
  db,
  type Tx,
  customer,
  file,
  ownUser,
  part,
  partCategory,
  partQuantity,
  partTransaction,
  role,
  roleViewPermissions,
  team,
  tPartCustomerAssociations,
  tPartFileAssociations,
  tPartTeamAssociations,
  tPartUserAssociations,
  tPartVendorAssociations,
  tTeamUserAssociations,
  vendor,
} from "../db/index.ts";
import { config } from "../config.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds, customerMini, fileShow, fileThumbnail, named, teamMini, userMini, vendorMini } from "../lib/dto.ts";
import { sendMail } from "../lib/emails.ts";
import { PermissionEntity, RoleCode } from "../lib/enums.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { reportError, withoutQueryValues } from "../lib/sentry.ts";
import { findOwned } from "../lib/tenant.ts";
import { can } from "../lib/permissions.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";
import { canView, groupBy, must } from "./inventory.ts";
import { cleanText } from "./sanitize.ts";

export type PartRow = typeof part.$inferSelect;
export type AfterCommit = () => Promise<unknown>;
export interface StockWorkOrder {
  id: number;
  title: string | null;
}

/** Runs side effects of a committed change; their failure must not turn the request into an error. */
export async function afterCommit(effects: AfterCommit[]): Promise<void> {
  for (const effect of effects) {
    try {
      await effect();
    } catch (error) {
      console.error(withoutQueryValues(error));
      reportError(error);
    }
  }
}

export const partMini = (p: PartRow) => ({
  id: p.id,
  name: p.name,
  description: p.description,
  cost: p.cost,
  unit: p.unit,
  nonStock: p.nonStock,
});

/** Users linked to each part, directly or through a team (Java `Part.getUsers`). */
export async function partUserIds(partIds: number[], tx: Tx | typeof db = db): Promise<Map<number, number[]>> {
  const direct = await tx
    .select({ partId: tPartUserAssociations.idPart, userId: tPartUserAssociations.idUser })
    .from(tPartUserAssociations)
    .where(inArray(tPartUserAssociations.idPart, partIds));
  const viaTeam = await tx
    .select({ partId: tPartTeamAssociations.idPart, userId: tTeamUserAssociations.idUser })
    .from(tPartTeamAssociations)
    .innerJoin(tTeamUserAssociations, eq(tTeamUserAssociations.idTeam, tPartTeamAssociations.idTeam))
    .where(inArray(tPartTeamAssociations.idPart, partIds));
  return new Map(
    [...groupBy([...direct, ...viaTeam], (r) => r.partId)].map(([id, rows]) => [id, [...new Set(rows.map((r) => r.userId))]]),
  );
}

/** Java `PartShowDTO`, for several parts in a fixed number of queries. */
export async function partsShow(rows: PartRow[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [assigned, teamLinks, customerLinks, vendorLinks, fileLinks, customValues] = await Promise.all([
    db.select().from(tPartUserAssociations).where(inArray(tPartUserAssociations.idPart, ids)),
    db.select().from(tPartTeamAssociations).where(inArray(tPartTeamAssociations.idPart, ids)),
    db.select().from(tPartCustomerAssociations).where(inArray(tPartCustomerAssociations.idPart, ids)),
    db.select().from(tPartVendorAssociations).where(inArray(tPartVendorAssociations.idPart, ids)),
    db.select().from(tPartFileAssociations).where(inArray(tPartFileAssociations.idPart, ids)),
    customFieldValuesByOwner("partId", ids),
  ]);
  const teamUsers = teamLinks.length
    ? await db.select().from(tTeamUserAssociations).where(inArray(tTeamUserAssociations.idTeam, teamLinks.map((l) => l.idTeam)))
    : [];
  const [categories, teams, customers, vendors, users] = await Promise.all([
    byIds(partCategory, rows.map((r) => r.categoryId)),
    byIds(team, teamLinks.map((l) => l.idTeam)),
    byIds(customer, customerLinks.map((l) => l.idCustomer)),
    byIds(vendor, vendorLinks.map((l) => l.idVendor)),
    byIds(ownUser, [...assigned, ...teamUsers].map((l) => l.idUser)),
  ]);
  const files = await byIds(file, [
    ...rows.map((r) => r.imageId),
    ...fileLinks.map((l) => l.idFile),
    ...[...users.values()].map((u) => u.imageId),
  ]);
  const mini = (userId: number) => {
    const u = users.get(userId);
    return userMini(u, u?.imageId ? files.get(u.imageId) : null);
  };
  const assignedBy = groupBy(assigned, (l) => l.idPart);
  const teamsBy = groupBy(teamLinks, (l) => l.idPart);
  const usersByTeam = groupBy(teamUsers, (l) => l.idTeam);
  const customersBy = groupBy(customerLinks, (l) => l.idPart);
  const vendorsBy = groupBy(vendorLinks, (l) => l.idPart);
  const filesBy = groupBy(fileLinks, (l) => l.idPart);

  return rows.map((r) => ({
    ...auditFields(r),
    name: r.name,
    cost: r.cost,
    category: r.categoryId ? named(categories.get(r.categoryId)) : null,
    nonStock: r.nonStock,
    barcode: r.barcode,
    description: r.description,
    quantity: r.quantity,
    additionalInfos: r.additionalInfos,
    area: r.area,
    minQuantity: r.minQuantity,
    location: null,
    image: fileThumbnail(r.imageId ? files.get(r.imageId) : null),
    assignedTo: (assignedBy.get(r.id) ?? []).map((l) => mini(l.idUser)),
    files: (filesBy.get(r.id) ?? []).map((l) => fileShow(files.get(l.idFile)!)),
    customers: (customersBy.get(r.id) ?? []).map((l) => customerMini(customers.get(l.idCustomer))),
    vendors: (vendorsBy.get(r.id) ?? []).map((l) => vendorMini(vendors.get(l.idVendor))),
    teams: (teamsBy.get(r.id) ?? []).map((l) =>
      teamMini(teams.get(l.idTeam), (usersByTeam.get(l.idTeam) ?? []).map((u) => mini(u.idUser))),
    ),
    unit: r.unit,
    customFieldValues: customValues.get(r.id) ?? [],
  }));
}

export const partShow = async (row: PartRow) => (await partsShow([row]))[0]!;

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
  const managers = await tx
    .select({ id: ownUser.id, email: ownUser.email })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .innerJoin(
      roleViewPermissions,
      and(
        eq(roleViewPermissions.roleId, role.id),
        eq(roleViewPermissions.viewPermissions, PermissionEntity.indexOf("SETTINGS")),
      ),
    )
    .where(
      and(
        eq(ownUser.companyId, row.companyId),
        eq(ownUser.enabled, true),
        notInArray(role.code, [RoleCode.indexOf("REQUESTER"), RoleCode.indexOf("VIEW_ONLY")]),
      ),
    );
  const assigned = await tx
    .select({ id: ownUser.id, email: ownUser.email })
    .from(tPartUserAssociations)
    .innerJoin(ownUser, eq(ownUser.id, tPartUserAssociations.idUser))
    .where(and(eq(tPartUserAssociations.idPart, row.id), eq(ownUser.enabled, true)));
  const users = [...new Map([...managers, ...assigned].map((u) => [u.id, u])).values()];
  const who = actor();

  return async () => {
    // The person who used the part gets the in-app notice; only managers and assignees are mailed.
    await notify({
      userIds: [...users.map((u) => u.id), who.id],
      includeActor: true,
      type: "PART",
      resourceId: row.id,
      messageKey: "lowStock",
      params: { name: row.name },
    });
    if (users.length)
      await sendMail({
        to: users.map((u) => u.email),
        subjectKey: "email.lowStockSubject",
        template: "low-stock",
        params: { partName: row.name, partLink: `${config.APP_URL}/parts/${row.id}` },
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
export async function assertFreeBarcode(barcode: string | null, exceptId?: number): Promise<void> {
  if (barcode === null) return;
  const where = [eq(part.companyId, actor().companyId), eq(part.barcode, barcode)];
  if (exceptId !== undefined) where.push(ne(part.id, exceptId));
  const [taken] = await db.select({ id: part.id }).from(part).where(and(...where)).limit(1);
  if (taken) throw new HttpError(406, "inventory.barcodeExists");
}
