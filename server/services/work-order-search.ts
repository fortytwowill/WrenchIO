/** Work order search fields, the per-person restriction of results, and the calendar. */
import { and, count, eq, exists, gte, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import {
  db,
  request,
  workOrder,
  workOrderAssignedTo,
  workOrderCustomers,
  workOrderFiles,
} from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { Priority, StatusStatus } from "../lib/enums.ts";
import { forbidden } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";
import { searchWhere, type FilterField, type SearchCriteria, type SearchFields } from "../lib/search.ts";
import { pmCalendarEvents } from "./preventive-maintenances.ts";
import { teamIdsOfUser, workOrderUserIds, type WorkOrderRow } from "./work-order-access.ts";
import { baseMiniOf } from "./work-order-dto.ts";

const assignedTo = {
  column: workOrderAssignedTo.assignedToId,
  exists: (condition: SQL) =>
    exists(
      db
        .select({ x: sql`1` })
        .from(workOrderAssignedTo)
        .where(and(eq(workOrderAssignedTo.workOrderId, workOrder.id), condition)),
    ),
};
const customers = {
  column: workOrderCustomers.customersId,
  exists: (condition: SQL) =>
    exists(
      db
        .select({ x: sql`1` })
        .from(workOrderCustomers)
        .where(and(eq(workOrderCustomers.workOrderId, workOrder.id), condition)),
    ),
};
const files = {
  column: workOrderFiles.filesId,
  exists: (condition: SQL) =>
    exists(
      db
        .select({ x: sql`1` })
        .from(workOrderFiles)
        .where(and(eq(workOrderFiles.workOrderId, workOrder.id), condition)),
    ),
};
const requestedBy = {
  column: request.createdBy,
  exists: (condition: SQL) =>
    exists(
      db
        .select({ x: sql`1` })
        .from(request)
        .where(and(eq(request.id, workOrder.parentRequestId), condition)),
    ),
};

/** `name` and `name.id` both address a reference column. */
const references = {
  asset: workOrder.assetId,
  location: workOrder.locationId,
  category: workOrder.categoryId,
  team: workOrder.teamId,
  primaryUser: workOrder.primaryUserId,
  completedBy: workOrder.completedById,
  image: workOrder.imageId,
  parentRequest: workOrder.parentRequestId,
  parentPreventiveMaintenance: workOrder.parentPreventiveMaintenanceId,
};

export const workOrderFields: SearchFields = {
  id: workOrder.id,
  title: workOrder.title,
  description: workOrder.description,
  customId: workOrder.customId,
  feedback: workOrder.feedback,
  status: { column: workOrder.status, enum: StatusStatus },
  priority: { column: workOrder.priority, enum: Priority },
  dueDate: workOrder.dueDate,
  completedOn: workOrder.completedOn,
  createdAt: workOrder.createdAt,
  updatedAt: workOrder.updatedAt,
  estimatedStartDate: workOrder.estimatedStartDate,
  estimatedDuration: workOrder.estimatedDuration,
  requiredSignature: workOrder.requiredSignature,
  archived: workOrder.archived,
  createdBy: workOrder.createdBy,
  company: workOrder.companyId,
  ...references,
  ...Object.fromEntries(Object.entries(references).map(([name, column]) => [`${name}.id`, column])),
  assignedTo,
  "assignedTo.id": assignedTo,
  customers,
  "customers.id": customers,
  files,
  "files.id": files,
  "parentRequest.createdBy": requestedBy,
};

/** Super accounts see their child companies, everyone else their own. */
const companyIds = (): number[] => {
  const me = actor();
  return me.childCompanyIds.length ? me.childCompanyIds : [me.companyId];
};

/** Adds what this person is restricted to; `assignedToUser` is the client's "only mine" switch. */
async function restriction(filters: FilterField[]): Promise<{ scope: SQL | undefined; filters: FilterField[] }> {
  const me = actor();
  const onlyMine = filters.some((f) => f.field === "assignedToUser");
  const rest = filters.filter((f) => f.field !== "assignedToUser");
  let scope: SQL | undefined;
  const mine = async (): Promise<SQL[]> => {
    const teams = await teamIdsOfUser(me.id);
    return [
      assignedTo.exists(eq(workOrderAssignedTo.assignedToId, me.id)),
      eq(workOrder.primaryUserId, me.id),
      ...(teams.length ? [inArray(workOrder.teamId, teams)] : []),
    ];
  };
  if (can("view", "WORK_ORDERS")) {
    if (!can("viewOther", "WORK_ORDERS")) scope = or(eq(workOrder.createdBy, me.id), ...(await mine()));
    else if (onlyMine) scope = or(...(await mine()));
  } else if (me.role.code === "REQUESTER") {
    scope = requestedBy.exists(eq(request.createdBy, me.id));
  }
  return { scope: and(inArray(workOrder.companyId, companyIds()), scope), filters: rest };
}

/** A location filter covers the location's whole subtree. */
export async function expandLocations(filter: FilterField): Promise<FilterField> {
  if (filter.field !== "location" || (filter.operation !== "eq" && filter.operation !== "in")) return filter;
  const raw = filter.operation === "in" ? (filter.values ?? []) : [filter.value];
  const ids = raw
    .map((v) => Number(typeof v === "object" && v !== null && "id" in v ? v.id : v))
    .filter((v) => Number.isSafeInteger(v) && v > 0);
  if (!ids.length) return filter;
  const tree = await db.execute<{ id: string }>(sql`
    with recursive tree as (
      select id from location where id in ${ids}
      union
      select l.id from location l join tree on l.parent_location_id = tree.id
    ) select id from tree`);
  const subtree = [...tree].map((row) => Number(row.id));
  return subtree.length ? { ...filter, operation: "in", value: "", values: subtree } : filter;
}

/** The criteria and scope to run a work order search with. */
export async function workOrderSearch(criteria: SearchCriteria) {
  const expanded = await Promise.all(criteria.filterFields.map(expandLocations));
  const { scope, filters } = await restriction(expanded);
  return { criteria: { ...criteria, filterFields: filters }, scope };
}

export async function countUrgent(): Promise<number> {
  const { scope } = await restriction([]);
  const soon = new Date(Date.now() + 2 * 24 * 3600 * 1000);
  const [row] = await db
    .select({ n: count() })
    .from(workOrder)
    .where(and(scope, lte(workOrder.dueDate, soon), sql`${workOrder.status} <> ${StatusStatus.indexOf("COMPLETE")}`));
  return row!.n;
}

async function visibleOnCalendar(row: WorkOrderRow): Promise<boolean> {
  const me = actor().id;
  return can("viewOther", "WORK_ORDERS") || row.createdBy === me || (await workOrderUserIds(row)).includes(me);
}

export interface DateRange {
  start: Date;
  end: Date;
  filterFields?: FilterField[] | null;
}

/** `POST /work-orders/events`: scheduled work orders plus upcoming preventive maintenance runs. */
export async function calendarEvents(range: DateRange, companyId: number | null): Promise<unknown[]> {
  if (!can("view", "WORK_ORDERS")) throw forbidden();
  let companies = companyIds();
  if (companyId !== null) {
    if (!companies.includes(companyId)) throw forbidden();
    companies = [companyId];
  }
  const filters = range.filterFields ?? [];
  const events: unknown[] = [...(await pmCalendarEvents(filters, range.end))];
  const { criteria, scope } = await workOrderSearch({
    filterFields: filters,
    direction: "ASC",
    pageNum: 0,
    pageSize: 10,
    sortField: "id",
  });
  const rows = await db
    .select()
    .from(workOrder)
    .where(
      and(
        scope,
        inArray(workOrder.companyId, companies),
        searchWhere(criteria, workOrderFields),
        or(
          and(gte(workOrder.estimatedStartDate, range.start), lte(workOrder.estimatedStartDate, range.end)),
          and(isNull(workOrder.estimatedStartDate), gte(workOrder.dueDate, range.start), lte(workOrder.dueDate, range.end)),
        ),
      ),
    )
    .orderBy(workOrder.id);
  for (const row of rows) {
    if (!(await visibleOnCalendar(row))) continue;
    const length = row.estimatedDuration > 0 ? row.estimatedDuration * 3_600_000 : 3_600_000;
    const date = row.estimatedStartDate ?? new Date(row.dueDate!.getTime() - length);
    const endDate = row.estimatedStartDate ? new Date(date.getTime() + length) : row.dueDate!;
    events.push({ type: "WORK_ORDER", event: baseMiniOf(row), date, endDate });
  }
  return events;
}
