import { and, avg, count, desc, eq, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { Router } from "express";
import {
  asset,
  db,
  revinfo,
  tTeamUserAssociations,
  workOrder,
  workOrderAssignedTo,
  workOrderAud,
  workOrderCategory,
  company,
} from "../../db/index.ts";
import { requireClient } from "../../auth/require-actor.ts";
import { actor } from "../../lib/context.ts";
import { Priority, StatusStatus } from "../../lib/enums.ts";
import {
  addDays,
  analyticsCompany,
  averageAge,
  buckets,
  COMPLETE,
  createdBetween,
  days,
  diff,
  HOUR,
  inRange,
  intDiv,
  javaDate,
  laborsOf,
  rangeAndCompany,
  realCreatedAt,
  startOfDay,
  sum,
  workers,
  workOrderCosts,
  workOrders,
  type Range,
  type WorkOrderRow,
} from "../../services/analytics.ts";

export const router = Router();
const base = "/analytics/work-orders";

const open = StatusStatus.indexOf("OPEN");
const onHold = StatusStatus.indexOf("ON_HOLD");
const inProgress = StatusStatus.indexOf("IN_PROGRESS");

const byStatus = (rows: { status: number | null }[]) => ({
  open: rows.filter((r) => r.status === open).length,
  onHold: rows.filter((r) => r.status === onHold).length,
  inProgress: rows.filter((r) => r.status === inProgress).length,
  complete: rows.filter((r) => r.status === COMPLETE).length,
});

const isCompliant = (w: WorkOrderRow) => w.dueDate == null || (w.completedOn != null && w.completedOn < w.dueDate);
const incomplete = (rows: WorkOrderRow[]) => rows.filter((w) => w.status !== COMPLETE);
const completed = (rows: WorkOrderRow[]) => rows.filter((w) => w.status === COMPLETE);

/** Work orders where the person is primary user, assignee or team member. */
function assignedTo(userId: number) {
  return or(
    eq(workOrder.primaryUserId, userId),
    inArray(
      workOrder.id,
      db.select({ id: workOrderAssignedTo.workOrderId }).from(workOrderAssignedTo).where(eq(workOrderAssignedTo.assignedToId, userId)),
    ),
    inArray(
      workOrder.teamId,
      db.select({ id: tTeamUserAssociations.idTeam }).from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idUser, userId)),
    ),
  );
}

const userCount = (u: { id: number; firstName: string; lastName: string }) => ({
  id: u.id,
  firstName: u.firstName,
  lastName: u.lastName,
  image: null,
  phone: null,
});

async function categoriesOf(companyId: number) {
  return db
    .select({ id: workOrderCategory.id, name: workOrderCategory.name })
    .from(workOrderCategory)
    .innerJoin(company, eq(company.companySettingsId, workOrderCategory.companySettingsId))
    .where(eq(company.id, companyId))
    .orderBy(workOrderCategory.id);
}

router.post(`${base}/complete/overview`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await createdBetween(companyId, range);
  const done = completed(rows);
  const reacted = rows.flatMap((w) => (w.firstTimeToReact ? [diff(w.createdAt, w.firstTimeToReact, HOUR)] : []));
  res.json({
    total: rows.length,
    complete: done.length,
    compliant: done.filter(isCompliant).length,
    avgCycleTime: await averageAge(done),
    mtta: intDiv(
      sum(reacted, (h) => h),
      reacted.length,
    ),
  });
});

router.get(`${base}/mobile/overview`, requireClient, async (req, res) => {
  const who = actor();
  const all = await workOrders(
    eq(workOrder.companyId, who.companyId),
    req.query.assignedToMe === "true" ? assignedTo(who.id) : undefined,
  );
  const active = all.filter((w) => !w.archived && w.status !== COMPLETE);
  const today = startOfDay(new Date());
  const tomorrow = addDays(today, 1);
  const counts = byStatus(active);
  res.json({
    open: counts.open,
    onHold: counts.onHold,
    inProgress: counts.inProgress,
    complete: completed(all).length,
    today: active.filter((w) => w.dueDate != null && w.dueDate > today && w.dueDate < tomorrow).length,
    high: active.filter((w) => w.priority === Priority.indexOf("HIGH")).length,
  });
});

router.get(`${base}/mobile/complete-compliant`, requireClient, async (_req, res) => {
  const weekStart = addDays(startOfDay(new Date()), -7);
  const all = await workOrders(eq(workOrder.companyId, actor().companyId));
  const done = completed(all);
  const compliant = done.filter(isCompliant);
  const now = new Date();
  const doneWeek = done.filter((w) => w.completedOn != null && w.completedOn < now && w.completedOn > weekStart);
  const compliantWeek = compliant.filter((w) => w.completedOn == null || w.completedOn > weekStart);
  res.json({
    complete: done.length,
    completeWeek: doneWeek.length,
    compliantRate: all.length ? compliant.length / all.length : 1,
    compliantRateWeek: doneWeek.length ? compliantWeek.length / doneWeek.length : 1,
  });
});

router.post(`${base}/incomplete/overview`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = incomplete(await createdBetween(companyId, range));
  const createdAt = await realCreatedAt(rows);
  const now = new Date();
  res.json({
    total: rows.length,
    averageAge: intDiv(
      sum(rows, (w) => days(createdAt(w), now)),
      rows.length,
    ),
  });
});

router.post(`${base}/incomplete/priority`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = incomplete(await createdBetween(companyId, range));
  const of = (name: Priority) => {
    const mine = rows.filter((w) => w.priority === Priority.indexOf(name));
    return { count: mine.length, estimatedHours: sum(mine, (w) => w.estimatedDuration) };
  };
  res.json({ none: of("NONE"), low: of("LOW"), medium: of("MEDIUM"), high: of("HIGH") });
});

router.post(`${base}/incomplete/statuses`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  res.json(byStatus(incomplete(await createdBetween(companyId, range))));
});

router.post(`${base}/incomplete/age/assets`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await db
    .select({
      id: asset.id,
      name: asset.name,
      count: count(workOrder.id),
      averageAge: avg(sql`extract(epoch from (current_timestamp - ${workOrder.createdAt})) / 86400`),
    })
    .from(workOrder)
    .innerJoin(asset, eq(asset.id, workOrder.assetId))
    .where(and(eq(workOrder.companyId, companyId), inRange(workOrder.createdAt, range), ne(workOrder.status, COMPLETE)))
    .groupBy(asset.id, asset.name)
    .orderBy(desc(count(workOrder.id)))
    .limit(10);
  res.json(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      customId: null,
      parentId: null,
      locationId: null,
      count: r.count,
      averageAge: Math.trunc(Number(r.averageAge ?? 0)),
    })),
  );
});

router.post(`${base}/incomplete/age/users`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const now = new Date();
  const result = await Promise.all(
    (await workers(companyId)).map(async (u) => {
      const rows = incomplete(await workOrders(assignedTo(u.id), inRange(workOrder.createdAt, range)));
      return {
        ...userCount(u),
        count: rows.length,
        averageAge: intDiv(
          sum(rows, (w) => days(w.createdAt, now)),
          rows.length,
        ),
      };
    }),
  );
  res.json(result);
});

router.post(`${base}/hours`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await createdBetween(companyId, range);
  res.json({
    estimated: sum(rows, (w) => w.estimatedDuration),
    actual: Math.trunc(
      sum(await laborsOf(rows), (l) => l.duration) / 3600,
    ),
  });
});

router.post(`${base}/complete/counts/primaryUser`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const result = await Promise.all(
    (await workers(companyId)).map(async (u) => ({
      ...userCount(u),
      count: completed(await workOrders(assignedTo(u.id), inRange(workOrder.createdAt, range))).length,
    })),
  );
  res.json(result);
});

router.post(`${base}/complete/counts/completedBy`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const result = await Promise.all(
    (await workers(companyId)).map(async (u) => ({
      ...userCount(u),
      count: completed(await workOrders(eq(workOrder.completedById, u.id), inRange(workOrder.createdAt, range))).length,
    })),
  );
  res.json(result);
});

router.post(`${base}/complete/counts/priority`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const done = completed(await createdBetween(companyId, range));
  res.json(Object.fromEntries(Priority.map((name, i) => [name, done.filter((w) => w.priority === i).length])));
});

router.post(`${base}/complete/counts/category`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const done = completed(await createdBetween(companyId, range));
  const categories = await categoriesOf(companyId);
  res.json(categories.map((c) => ({ ...c, count: done.filter((w) => w.categoryId === c.id).length })));
});

/** The five weeks ending today, oldest first, each with the work completed in it. */
async function completedWeeks(companyId: number) {
  const today = startOfDay(new Date());
  return Promise.all(
    [4, 3, 2, 1, 0].map(async (i) => {
      const date = addDays(today, -7 * i);
      const rows = await workOrders(
        eq(workOrder.companyId, companyId),
        eq(workOrder.status, COMPLETE),
        inRange(workOrder.completedOn, { start: addDays(date, -7), end: date }),
      );
      return { date, rows };
    }),
  );
}

const isReactive = (w: WorkOrderRow) => w.parentPreventiveMaintenanceId == null;

router.get(`${base}/complete/counts/week`, requireClient, async (req, res) => {
  const weeks = await completedWeeks(analyticsCompany(req));
  res.json(
    weeks.map(({ date, rows }) => ({
      count: rows.length,
      compliant: rows.filter(isCompliant).length,
      reactive: rows.filter(isReactive).length,
      date: javaDate(date),
    })),
  );
});

router.get(`${base}/complete/time/week`, requireClient, async (req, res) => {
  const weeks = await completedWeeks(analyticsCompany(req));
  res.json(
    await Promise.all(
      weeks.map(async ({ date, rows }) => {
        const labors = await laborsOf(rows);
        const reactive = new Set(rows.filter(isReactive).map((w) => w.id));
        return {
          total: sum(labors, (l) => l.duration),
          reactive: sum(
            labors.filter((l) => reactive.has(l.workOrderId)),
            (l) => l.duration,
          ),
          date: javaDate(date),
        };
      }),
    ),
  );
});

router.post(`${base}/complete/costs-time`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const done = completed(await createdBetween(companyId, range));
  const costs = await workOrderCosts(done);
  const total = costs.laborCost + costs.partCost + costs.additionalCost;
  res.json({
    total,
    average: done.length ? total / done.length : 0,
    additionalCost: costs.additionalCost,
    laborCost: costs.laborCost,
    partCost: costs.partCost,
    laborTime: costs.laborTime,
  });
});

router.post(`${base}/complete/costs/date`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await workOrders(
    eq(workOrder.companyId, companyId),
    eq(workOrder.status, COMPLETE),
    isNotNull(workOrder.completedOn),
    inRange(workOrder.completedOn, range),
  );
  rows.sort((a, b) => a.completedOn!.getTime() - b.completedOn!.getTime());
  let next = 0;
  const result = [];
  for (const { from, to } of buckets(range)) {
    const start = next;
    while (next < rows.length && rows[next]!.completedOn! <= to) next++;
    const costs = await workOrderCosts(rows.slice(start, next));
    result.push({
      partCost: costs.partCost,
      additionalCost: costs.additionalCost,
      laborCost: costs.laborCost,
      date: javaDate(from),
    });
  }
  res.json(result);
});

/** The status each work order had at `date`, from the audit trail; the current one if it has none. */
async function statusesAt(rows: WorkOrderRow[], date: Date): Promise<(number | null)[]> {
  if (!rows.length) return [];
  const audits = await db
    .selectDistinctOn([workOrderAud.id], { id: workOrderAud.id, status: workOrderAud.status })
    .from(workOrderAud)
    .innerJoin(revinfo, eq(revinfo.rev, workOrderAud.rev))
    .where(
      and(
        inArray(
          workOrderAud.id,
          rows.map((w) => w.id),
        ),
        lte(revinfo.revtstmp, date.getTime()),
      ),
    )
    .orderBy(workOrderAud.id, desc(revinfo.revtstmp), desc(revinfo.rev));
  const byId = new Map(audits.map((a) => [a.id, a.status]));
  return rows.map((w) => (byId.has(w.id) ? byId.get(w.id)! : w.status));
}

router.post(`${base}/statuses`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  res.json(
    await Promise.all(
      buckets(range).map(async ({ from, to }) => {
        const window: Range = { start: range.start, end: to };
        const statuses = await statusesAt(await createdBetween(companyId, window), to);
        return { ...byStatus(statuses.map((status) => ({ status }))), date: javaDate(from) };
      }),
    ),
  );
});
