import { and, desc, eq, lt, sql, type SQL } from "drizzle-orm";
import { Router } from "express";
import { asset, assetDowntime, db, labor, workOrder } from "../../db/index.ts";
import { requireClient } from "../../auth/require-actor.ts";
import { actor } from "../../lib/context.ts";
import { forbidden } from "../../lib/errors.ts";
import { intParam } from "../../lib/http.ts";
import { can } from "../../lib/permissions.ts";
import { findOwned } from "../../lib/tenant.ts";
import {
  buckets,
  countedWhere,
  COMPLETE,
  createdBetween,
  days,
  diff,
  HOUR,
  inRange,
  intDiv,
  javaDate,
  laborsOf,
  parseRange,
  rangeAndCompany,
  sum,
  workOrderCosts,
  workOrders,
  type Range,
  type WorkOrderRow,
  includeLabor,
} from "../../services/analytics.ts";

export const router = Router();
const base = "/analytics/assets";

type Downtime = typeof assetDowntime.$inferSelect;
type StartedDowntime = Downtime & { startsOn: Date };

const endOf = (d: StartedDowntime) => new Date(d.startsOn.getTime() + d.duration * 1000);

async function downtimes(...where: Parameters<typeof and>): Promise<StartedDowntime[]> {
  const rows = await db
    .select()
    .from(assetDowntime)
    .where(and(...where))
    .orderBy(assetDowntime.startsOn);
  return rows.filter((d): d is StartedDowntime => d.startsOn != null);
}

const companyDowntimes = (companyId: number, range: Range) =>
  downtimes(eq(assetDowntime.companyId, companyId), inRange(assetDowntime.startsOn, range));

/** Hours between the first and last event divided by the gaps; needs at least three events. */
const meanGapHours = (dates: Date[]): number =>
  dates.length > 2
    ? intDiv(
        diff(
          new Date(Math.min(...dates.map(Number))),
          new Date(Math.max(...dates.map(Number))),
          HOUR,
        ),
        dates.length - 1,
      )
    : 0;

const downtimeMeantime = (rows: StartedDowntime[]) => meanGapHours(rows.map((d) => d.startsOn));

const mini = (id: number, name: string | null) => ({ id, name, customId: null, parentId: null, locationId: null });

/** Cost per work order, as the Java native queries computed it. */
const woCosts = (companyId: number, { start, end }: Range) => sql`
  select wo.id, wo.asset_id, wo.created_at, wo.completed_on, wo.parent_request_id,
    coalesce((select sum(l.hourly_rate * l.duration / 3600) from labor l where l.work_order_id = wo.id), 0) as labor_cost,
    coalesce((select sum(l.duration) from labor l where l.work_order_id = wo.id), 0) as labor_time,
    coalesce((select sum(p.cost * pq.quantity) from part_quantity pq join part p on p.id = pq.part_id
      where pq.work_order_id = wo.id), 0) as part_cost,
    coalesce((select sum(ac.cost) from additional_cost ac where ac.work_order_id = wo.id), 0) as additional_cost
  from work_order wo
  where wo.company_id = ${companyId} and wo.status = ${COMPLETE}
    and wo.created_at between ${start.toISOString()} and ${end.toISOString()}`;

const raw = async (query: SQL): Promise<Record<string, unknown>[]> => Array.from(await db.execute(query));

const n = (value: unknown) => Number(value ?? 0);

router.post(`${base}/time-cost`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await raw(sql`
    with agg as (${woCosts(companyId, range)})
    select a.id, a.name, sum(agg.labor_time) as time, sum(agg.labor_cost) as labor_cost,
      sum(agg.part_cost) as part_cost, sum(agg.additional_cost) as additional_cost
    from agg join asset a on a.id = agg.asset_id
    group by a.id, a.name
    order by sum(agg.labor_time) + sum(agg.labor_cost) + sum(agg.part_cost) + sum(agg.additional_cost) desc
    limit 10`);
  res.json(
    rows.map((r) => ({
      ...mini(n(r.id), r.name as string),
      time: Math.trunc(n(r.time)),
      cost: n(r.part_cost) + n(r.additional_cost) + (includeLabor() ? n(r.labor_cost) : 0),
    })),
  );
});

router.post(`${base}/overview`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const events = await companyDowntimes(companyId, range);
  const downtime = sum(events, (d) =>
    diff(
      new Date(Math.max(d.startsOn.getTime(), range.start.getTime())),
      new Date(Math.min(endOf(d).getTime(), range.end.getTime())),
      1000,
    ),
  );
  const assets = await db
    .select({ createdAt: asset.createdAt, inServiceDate: asset.inServiceDate })
    .from(asset)
    .where(and(eq(asset.companyId, companyId), lt(asset.createdAt, range.end)));
  const living = sum(assets, (a) => {
    const since = a.inServiceDate ?? a.createdAt;
    return diff(since < range.start ? range.start : since, range.end, 1000);
  });
  res.json({
    downtime,
    availability: intDiv((living - downtime) * 100, living),
    downtimeEvents: events.length,
  });
});

router.post(`${base}/downtimes`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const start = range.start.toISOString();
  const end = range.end.toISOString();
  const rows = await raw(sql`
    select a.id, a.name, count(ad.id) as cnt,
      coalesce(sum(greatest(0, extract(epoch from (
        least(ad.starts_on + (ad.duration * interval '1 second'), ${end}::timestamptz)
        - greatest(ad.starts_on, ${start}::timestamptz))))), 0) as total_duration,
      extract(epoch from (${end}::timestamptz - greatest(coalesce(a.in_service_date, a.created_at), ${start}::timestamptz))) as living_time
    from asset a
    left join asset_downtime ad on ad.asset_id = a.id and ad.starts_on <= ${end}
      and (ad.starts_on + (ad.duration * interval '1 second')) >= ${start}
    where a.company_id = ${companyId} and a.created_at < ${end}
    group by a.id, a.name, a.in_service_date, a.created_at
    having count(ad.id) > 0
    order by cnt desc
    limit 10`);
  res.json(
    rows.map((r) => ({
      ...mini(n(r.id), r.name as string),
      count: n(r.cnt),
      percent: intDiv(Math.trunc(n(r.total_duration)) * 100, Math.trunc(n(r.living_time))),
    })),
  );
});

/** Mean days from the end of one downtime to the start of the next. */
function mtbfDays(rows: StartedDowntime[]): number {
  if (rows.length < 2) return 0;
  const gaps = rows.slice(1).map((next, i) => days(endOf(rows[i]!), next.startsOn));
  return intDiv(
    sum(gaps, (g) => g),
    gaps.length,
  );
}

router.post(`${base}/mtbf`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const top = await db
    .select({ id: asset.id, name: asset.name })
    .from(asset)
    .innerJoin(assetDowntime, and(eq(assetDowntime.assetId, asset.id), inRange(assetDowntime.startsOn, range)))
    .where(and(eq(asset.companyId, companyId), lt(asset.createdAt, range.end)))
    .groupBy(asset.id, asset.name)
    .having(sql`count(${assetDowntime.id}) >= 2`)
    .orderBy(desc(sql`count(${assetDowntime.id})`))
    .limit(10);
  res.json(
    await Promise.all(
      top.map(async (a) => ({
        ...mini(a.id, a.name),
        mtbf: mtbfDays(await downtimes(eq(assetDowntime.assetId, a.id), inRange(assetDowntime.startsOn, range))),
      })),
    ),
  );
});

router.post(`${base}/meantimes`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await createdBetween(companyId, range);
  res.json({
    betweenDowntimes: downtimeMeantime(await companyDowntimes(companyId, range)),
    betweenMaintenances: meanGapHours(rows.map((w) => w.createdAt)),
  });
});

router.post(`${base}/repair-times`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const rows = await raw(sql`
    select a.id, a.name,
      coalesce(avg(extract(day from (wo.completed_on - coalesce(pr.created_at, wo.created_at)))), 0) as avg_duration
    from work_order wo join asset a on a.id = wo.asset_id
    left join request pr on wo.parent_request_id = pr.id
    where wo.company_id = ${companyId} and wo.status = ${COMPLETE} and wo.completed_on is not null
      and wo.created_at between ${range.start.toISOString()} and ${range.end.toISOString()}
    group by a.id, a.name
    order by avg_duration desc
    limit 10`);
  res.json(rows.map((r) => ({ ...mini(n(r.id), r.name as string), duration: Math.trunc(n(r.avg_duration)) })));
});

router.post(`${base}/downtimes/meantime/date`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  res.json(
    await Promise.all(
      buckets(range).map(async ({ from, to }) => ({
        meantime: downtimeMeantime(await companyDowntimes(companyId, { start: from, end: to })),
        date: javaDate(from),
      })),
    ),
  );
});

router.post(`${base}/costs/overview`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const [acquisition] = await raw(sql`
    select coalesce(sum(acquisition_cost), 0) as total from asset
    where company_id = ${companyId} and created_at < ${range.end.toISOString()} and acquisition_cost is not null`);
  const [totals] = await raw(sql`
    with c as (${woCosts(companyId, range)})
    select coalesce(sum(c.labor_cost), 0) as labor, coalesce(sum(c.part_cost), 0) as part,
      coalesce(sum(c.additional_cost), 0) as extra,
      coalesce(sum(c.labor_cost) filter (where a.acquisition_cost is not null), 0) as labor_acq,
      coalesce(sum(c.part_cost) filter (where a.acquisition_cost is not null), 0) as part_acq,
      coalesce(sum(c.additional_cost) filter (where a.acquisition_cost is not null), 0) as extra_acq
    from c join asset a on a.id = c.asset_id`);
  const withLabor = includeLabor();
  const totalAcquisitionCost = n(acquisition!.total);
  const ravCosts = n(totals!.part_acq) + n(totals!.extra_acq) + (withLabor ? n(totals!.labor_acq) : 0);
  res.json({
    rav: totalAcquisitionCost === 0 ? 0 : (ravCosts * 100) / totalAcquisitionCost,
    totalWOCosts: n(totals!.part) + n(totals!.extra) + (withLabor ? n(totals!.labor) : 0),
    totalAcquisitionCost,
  });
});

router.post(`${base}/downtimes/costs`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  const start = range.start.toISOString();
  const end = range.end.toISOString();
  const rows = await raw(sql`
    with wo_costs as (
      select c.asset_id, sum(c.labor_cost) as labor_cost, sum(c.part_cost) as part_cost,
        sum(c.additional_cost) as additional_cost
      from (${woCosts(companyId, range)}) c group by c.asset_id),
    downtime_agg as (
      select ad.asset_id, coalesce(sum(greatest(0, extract(epoch from (
        least(ad.starts_on + (ad.duration * interval '1 second'), ${end}::timestamptz)
        - greatest(ad.starts_on, ${start}::timestamptz))))), 0) as total_duration
      from asset_downtime ad
      where ad.starts_on <= ${end} and (ad.starts_on + (ad.duration * interval '1 second')) >= ${start}
      group by ad.asset_id)
    select a.id, a.name, coalesce(d.total_duration, 0) as duration, coalesce(w.labor_cost, 0) as labor_cost,
      coalesce(w.part_cost, 0) as part_cost, coalesce(w.additional_cost, 0) as additional_cost
    from asset a
    left join wo_costs w on w.asset_id = a.id
    left join downtime_agg d on d.asset_id = a.id
    where a.company_id = ${companyId} and a.created_at < ${end} and (w.asset_id is not null or d.asset_id is not null)
    order by duration desc
    limit 10`);
  res.json(
    rows.map((r) => ({
      ...mini(n(r.id), r.name as string),
      duration: Math.trunc(n(r.duration)),
      workOrdersCosts: n(r.part_cost) + n(r.additional_cost) + (includeLabor() ? n(r.labor_cost) : 0),
    })),
  );
});

async function allCost(rows: WorkOrderRow[], options?: { visibleRates: boolean }): Promise<number> {
  const costs = await workOrderCosts(rows, options);
  return costs.partCost + costs.additionalCost + (includeLabor() ? costs.laborCost : 0);
}

router.post(`${base}/downtimes/costs/date`, requireClient, async (req, res) => {
  const { range, companyId } = rangeAndCompany(req);
  res.json(
    await Promise.all(
      buckets(range).map(async ({ from, to }) => {
        const window = { start: from, end: to };
        const done = await workOrders(
          eq(workOrder.companyId, companyId),
          eq(workOrder.status, COMPLETE),
          inRange(workOrder.completedOn, window),
        );
        return {
          duration: sum(await companyDowntimes(companyId, window), (d) => d.duration),
          workOrdersCosts: await allCost(done),
          date: javaDate(from),
        };
      }),
    ),
  );
});

/** Seconds worked, counting time two people (or timers) overlapped only once. */
function workedSeconds(labors: (typeof labor.$inferSelect)[]): number {
  let total = 0;
  let coveredUntil = 0;
  for (const l of labors.filter((x) => x.startedAt).sort((a, b) => a.startedAt!.getTime() - b.startedAt!.getTime())) {
    const start = l.startedAt!.getTime();
    const end = start + l.duration * 1000;
    // An entry inside an earlier one adds nothing.
    total += Math.trunc(Math.max(0, end - Math.max(start, coveredUntil)) / 1000);
    coveredUntil = Math.max(coveredUntil, end);
  }
  return total;
}

router.post(`${base}/:id/overview`, requireClient, async (req, res) => {
  const range = parseRange(req);
  const found = await findOwned(asset, intParam(req));
  if (!can("view", "ASSETS") || !(can("viewOther", "ASSETS") || found.createdBy === actor().id)) throw forbidden();
  const id = found.id;
  const rows = await workOrders(eq(workOrder.assetId, id), inRange(workOrder.createdAt, range), countedWhere());
  const events = await downtimes(eq(assetDowntime.assetId, id), inRange(assetDowntime.startsOn, range));
  const since = found.inServiceDate ?? found.createdAt;
  const from = range.start > since ? range.start : since;
  const now = new Date();
  const to = range.end < now ? range.end : now;
  const uptime =
    from > to
      ? 0
      : diff(from, to, 1000) -
        sum(
          await downtimes(eq(assetDowntime.assetId, id), inRange(assetDowntime.startsOn, { start: from, end: to })),
          (d) => d.duration,
        );
  res.json({
    mtbf: mtbfDays(events),
    mttr: intDiv(Math.trunc(workedSeconds(await laborsOf(rows)) / 60), rows.length),
    downtime: sum(events, (d) => d.duration),
    uptime,
    totalCost: await allCost(rows, { visibleRates: !can("view", "ANALYTICS") }),
  });
});
