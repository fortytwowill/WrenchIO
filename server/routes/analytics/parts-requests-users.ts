import { and, eq, gt, inArray } from "drizzle-orm";
import { Router } from "express";
import {
  asset,
  company,
  db,
  ownUser,
  part,
  partCategory,
  partTransaction,
  request,
  workOrder,
  workOrderCategory,
} from "../../db/index.ts";
import { requireClient } from "../../auth/require-actor.ts";
import { actor } from "../../lib/context.ts";
import { Priority } from "../../lib/enums.ts";
import { forbidden } from "../../lib/errors.ts";
import { intParam } from "../../lib/http.ts";
import { can } from "../../lib/permissions.ts";
import {
  addDays,
  averageAge,
  buckets,
  COMPLETE,
  inRange,
  javaDate,
  rangeAndCompany,
  startOfDay,
  sum,
  workOrders,
  type Range,
} from "../../services/analytics.ts";
import { groupBy } from "../../lib/dto.ts";

export const router = Router();

// ---- parts

/** Parts taken out of stock in the range. */
const consumptions = (companyId: number, range: Range) =>
  db
    .select({
      quantity: partTransaction.quantity,
      createdAt: partTransaction.createdAt,
      partId: part.id,
      name: part.name,
      price: part.cost,
      unit: part.unit,
      categoryId: part.categoryId,
      workOrderCategoryId: workOrder.categoryId,
      assetId: asset.id,
      assetName: asset.name,
    })
    .from(partTransaction)
    .innerJoin(part, eq(part.id, partTransaction.partId))
    .leftJoin(workOrder, eq(workOrder.id, partTransaction.workOrderId))
    .leftJoin(asset, eq(asset.id, workOrder.assetId))
    .where(and(eq(partTransaction.companyId, companyId), inRange(partTransaction.createdAt, range), gt(partTransaction.quantity, 0)));

const costOf = (rows: { price: number; quantity: number }[]) => sum(rows, (r) => r.price * r.quantity);

router.post("/analytics/parts/consumptions/overview", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await consumptions(companyId, range);
  res.json({
    totalConsumptionCost: costOf(rows),
    consumedCount: sum(
      rows.filter((r) => r.unit == null),
      (r) => Math.trunc(r.quantity),
    ),
  });
});

router.post("/analytics/parts/consumptions/pareto", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const byPart = groupBy(await consumptions(companyId, range), (r) => r.partId);
  const rows = [...byPart].map(([id, mine]) => ({
    id,
    name: mine[0]!.name,
    description: null,
    cost: costOf(mine),
    unit: null,
    nonStock: false,
  }));
  res.json(rows.sort((a, b) => b.cost - a.cost || a.id - b.id));
});

router.post("/analytics/parts/consumptions/assets", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  // The Java query selected by the work order's creation date, not the consumption's.
  const rows = await db
    .select({ id: asset.id, name: asset.name, price: part.cost, quantity: partTransaction.quantity })
    .from(partTransaction)
    .innerJoin(workOrder, eq(workOrder.id, partTransaction.workOrderId))
    .innerJoin(asset, eq(asset.id, workOrder.assetId))
    .innerJoin(part, eq(part.id, partTransaction.partId))
    .where(and(eq(asset.companyId, companyId), inRange(workOrder.createdAt, range), gt(partTransaction.quantity, 0)));
  res.json(
    [...groupBy(rows, (r) => r.id)]
      .map(([id, mine]) => ({
        id,
        name: mine[0]!.name,
        customId: null,
        parentId: null,
        locationId: null,
        cost: costOf(mine),
      }))
      .sort((a, b) => b.cost - a.cost)
      .slice(0, 10),
  );
});

type CategoryTable = typeof partCategory | typeof workOrderCategory;

const categories = (table: CategoryTable, companyId: number) =>
  db
    .select({ id: table.id, name: table.name })
    .from(table)
    .innerJoin(company, eq(company.companySettingsId, table.companySettingsId))
    .where(eq(company.id, companyId))
    .orderBy(table.id);

router.post("/analytics/parts/consumptions/parts-category", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const byCategory = groupBy(await consumptions(companyId, range), (r) => r.categoryId);
  res.json(
    (await categories(partCategory, companyId)).map((c) => ({
      ...c,
      cost: costOf(byCategory.get(c.id) ?? []),
    })),
  );
});

router.post("/analytics/parts/consumptions/work-order-category", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const byCategory = groupBy(await consumptions(companyId, range), (r) => r.workOrderCategoryId);
  res.json(
    (await categories(workOrderCategory, companyId)).map((c) => ({
      ...c,
      cost: costOf(byCategory.get(c.id) ?? []),
    })),
  );
});

router.post("/analytics/parts/consumptions/date", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  res.json(
    await Promise.all(
      buckets(range).map(async ({ from, to }) => ({
        cost: costOf(await consumptions(companyId, { start: from, end: to })),
        date: javaDate(from),
      })),
    ),
  );
});

// ---- requests

type RequestRow = typeof request.$inferSelect;

const requestsBetween = (companyId: number, range: Range) =>
  db.select().from(request).where(and(eq(request.companyId, companyId), inRange(request.createdAt, range)));

/** The work orders of those requests that are complete, keyed by id. */
async function completedOrders(rows: RequestRow[]) {
  const ids = rows.flatMap((r) => (r.workOrderId == null ? [] : [r.workOrderId]));
  return ids.length ? workOrders(inArray(workOrder.id, ids), eq(workOrder.status, COMPLETE)) : [];
}

router.post("/analytics/requests/overview", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await requestsBetween(companyId, range);
  res.json({
    approved: rows.filter((r) => r.workOrderId != null).length,
    pending: rows.filter((r) => r.workOrderId == null && !r.cancelled).length,
    cancelled: rows.filter((r) => r.cancelled).length,
    cycleTime: await averageAge(await completedOrders(rows)),
  });
});

router.post("/analytics/requests/priority", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await requestsBetween(companyId, range);
  const of = (name: Priority) => ({ count: rows.filter((r) => r.priority === Priority.indexOf(name)).length });
  res.json({ none: of("NONE"), low: of("LOW"), medium: of("MEDIUM"), high: of("HIGH") });
});

router.post("/analytics/requests/cycle-time/date", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  res.json(
    await Promise.all(
      buckets(range).map(async ({ from, to }) => ({
        cycleTime: await averageAge(await completedOrders(await requestsBetween(companyId, { start: from, end: to }))),
        date: javaDate(from),
      })),
    ),
  );
});

router.post("/analytics/requests/counts/category", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const byCategory = groupBy(await requestsBetween(companyId, range), (r) => r.categoryId);
  res.json(
    (await categories(workOrderCategory, companyId)).map((c) => ({
      ...c,
      count: byCategory.get(c.id)?.length ?? 0,
    })),
  );
});

router.post("/analytics/requests/received-and-resolved", requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  res.json(
    await Promise.all(
      buckets(range).map(async ({ from, to }) => {
        const received = (await requestsBetween(companyId, { start: from, end: to })).filter((r) => !r.cancelled);
        const done = new Set((await completedOrders(received)).map((w) => w.id));
        return {
          received: received.length,
          resolved: received.filter((r) => r.workOrderId != null && done.has(r.workOrderId)).length,
          date: javaDate(from),
        };
      }),
    ),
  );
});

// ---- users

router.get("/analytics/users/me/work-orders/overview", requireClient, async (_req, res) => {
  const who = actor().id;
  res.json({
    created: await db.$count(workOrder, eq(workOrder.createdBy, who)),
    completed: await db.$count(workOrder, eq(workOrder.completedById, who)),
  });
});

router.get("/analytics/users/two-weeks/work-orders/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  if (!can("view", "PEOPLE_AND_TEAMS")) throw forbidden();
  const [found] = await db
    .select({ id: ownUser.id })
    .from(ownUser)
    .where(and(eq(ownUser.id, id), eq(ownUser.companyId, actor().companyId)));
  if (!found) throw forbidden();
  const today = startOfDay(new Date());
  const window = { start: addDays(today, -14), end: new Date() };
  const created = await workOrders(eq(workOrder.createdBy, id), inRange(workOrder.createdAt, window));
  const done = await workOrders(eq(workOrder.completedById, id), inRange(workOrder.createdAt, window));
  res.json(
    Array.from({ length: 14 }, (_, i) => {
      const date = addDays(today, i - 13);
      const on = (w: { createdAt: Date }) => startOfDay(w.createdAt).getTime() === date.getTime();
      return { created: created.filter(on).length, completed: done.filter(on).length, date: javaDate(date) };
    }),
  );
});
