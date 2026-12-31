/** Tools the assistant may call. Each one shows only what the signed-in person may already see. */
import { and, asc, count, desc, eq, ilike, inArray, lt, or } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { asset, comment, db, location, ownUser, part, preventiveMaintenance, request, workOrder } from "../db/index.ts";
import { workingRoleIds } from "../services/audience.ts";
import { dayOf, startOfDay } from "../services/days.ts";
import { assetReply, viewableAsset, visibleAssets } from "../services/assets.ts";
import { pmListScope } from "../services/preventive-maintenances.ts";
import { canViewRequest, requestListScope, requestShow, requestStateWhere, requestSearchFields, type RequestRow } from "../services/requests.ts";
import { assignedToUser, assignedToMe, viewableWorkOrder, type WorkOrderRow } from "../services/work-order-access.ts";
import { orderedWorkOrders, workOrderShow } from "../services/work-order-dto.ts";
import { taskShows, tasksOf } from "../services/tasks.ts";
import { expandLocations, workOrderFields, workOrderSearch } from "../services/work-order-search.ts";
import { visibleLocations } from "../services/locations.ts";
import { visibleParts } from "../services/parts.ts";
import { AssetStatus, Priority, StatusStatus, enumName } from "./enums.ts";
import { forbidden, HttpError, notFound } from "./errors.ts";
import { findOwned, inCompany } from "./tenant.ts";
import { can } from "./permissions.ts";
import { type FilterField, searchCriteria, searchPage } from "./search.ts";
import { logFailure } from "./sentry.ts";
import { t } from "../i18n/index.ts";
import type { Card, ChatEvent, Draft } from "./ai-types.ts";

const DAY = 86_400_000;
const OPEN_STATUSES = ["OPEN", "IN_PROGRESS", "ON_HOLD"] as const;

export interface Outcome {
  result: unknown;
  event?: ChatEvent;
}

interface ToolDef {
  name: string;
  description: string;
  input: z.ZodType;
  allowed: () => boolean;
  run: (raw: unknown, timeZone: string) => Promise<Outcome>;
}

function tool<I extends z.ZodType>(def: {
  name: string;
  description: string;
  input: I;
  allowed: () => boolean;
  run: (input: z.output<I>, timeZone: string) => Promise<Outcome>;
}): ToolDef {
  return {
    name: def.name,
    description: def.description,
    input: def.input,
    allowed: def.allowed,
    run: async (raw, timeZone) => {
      const parsed = def.input.safeParse(raw);
      if (!parsed.success) return { result: { error: z.prettifyError(parsed.error) } };
      return def.run(parsed.data, timeZone);
    },
  };
}

const fail = (message: string): Outcome => ({ result: { error: message } });

const day = z.string().refine((value) => z.iso.date().safeParse(value).success).describe("Calendar day, YYYY-MM-DD");
const id = z.number().int().min(1);
const limit = z.number().int().min(1).max(20).default(10);
const text = z.string().max(200).optional();

/** Splits a free-text question into at most five words; each word must match one of the columns. */
const words = (value: string | undefined) => (value ?? "").split(/\s+/).filter(Boolean).slice(0, 5);
const likePattern = (word: string) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;
const wordsMatch = (value: string | undefined, columns: PgColumn[]) =>
  words(value).map((word) => or(...columns.map((column) => ilike(column, likePattern(word)))));

const wordFilters = (value: string | undefined, fields: string[]): FilterField[] =>
  words(value).map((word) => {
    const [first, ...rest] = fields;
    return {
      field: first!,
      operation: "cn",
      value: word,
      alternatives: rest.map((field) => ({ field, operation: "cn", value: word })),
    };
  });

const cut = (value: string | null | undefined, max: number) => (value ? value.slice(0, max) : null);
const cardDay = (at: Date | null, zone: string) => (at ? new Date(dayOf(at, zone) * DAY).toISOString().slice(0, 10) : null);
const utcDay = (at: Date | null) => (at ? at.toISOString().slice(0, 10) : null);

const workOrderCard = (row: WorkOrderRow, zone: string): Card => ({
  kind: "workOrder",
  id: row.id,
  ref: row.customId,
  title: row.title,
  status: enumName(StatusStatus, row.status) ?? "OPEN",
  priority: enumName(Priority, row.priority) ?? "NONE",
  date: cardDay(row.dueDate, zone),
  context: null,
  stock: null,
  note: cut(row.description, 2000),
});

const requestCard = (row: RequestRow): Card => ({
  kind: "request",
  id: row.id,
  ref: row.customId,
  title: row.title,
  status: row.cancelled ? "REJECTED" : row.workOrderId ? "APPROVED" : "PENDING",
  priority: enumName(Priority, row.priority) ?? "NONE",
  date: utcDay(row.dueDate),
  context: null,
  stock: null,
  note: cut(row.description, 2000),
});

const found = (total: number, items: Card[]): Outcome => ({
  result: { total, records: items },
  ...(items.length ? { event: { type: "results" as const, items, total } } : {}),
});

const single = (card: Card, result: unknown): Outcome => ({ result, event: { type: "results", items: [card], total: 1 } });

/** A pick a draft refers to: an asset or location of the company that is not archived. */
async function pickedAsset(assetId: number | null | undefined) {
  if (!assetId) return null;
  const [row] = await db
    .select({ id: asset.id, name: asset.name })
    .from(asset)
    .where(and(eq(asset.id, assetId), inCompany(asset), eq(asset.archived, false)));
  if (!row) throw notFound();
  return row;
}

async function pickedLocation(locationId: number | null | undefined) {
  if (!locationId) return null;
  const [row] = await db.select({ id: location.id, name: location.name }).from(location).where(and(eq(location.id, locationId), inCompany(location)));
  if (!row) throw notFound();
  return row;
}

const draftInput = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().max(4000).default(""),
  priority: z.enum(Priority).default("NONE"),
  dueDate: day.nullish(),
  assetId: id.nullish(),
  locationId: id.nullish(),
});

async function draftOutcome(kind: Draft["kind"], input: z.output<typeof draftInput>): Promise<Outcome> {
  const draft: Draft = {
    kind,
    title: input.title,
    description: input.description,
    priority: input.priority,
    dueDate: input.dueDate ?? null,
    asset: await pickedAsset(input.assetId),
    location: await pickedLocation(input.locationId),
  };
  return {
    result: "Shown to the user. Nothing is saved until they create it.",
    event: { type: "draft", draft },
  };
}

const workOrderSortFields = { priority: "priority", dueDate: "dueDate", newest: "createdAt" } as const;

const findWorkOrders = tool({
  name: "find_work_orders",
  description: "Find work orders you may see. Use it for questions about open, overdue, assigned or due work.",
  input: z.object({
    text: text.describe("Words in the title, description or custom id"),
    status: z.array(z.enum(StatusStatus)).max(4).optional(),
    priority: z.array(z.enum(Priority)).max(4).optional(),
    overdue: z.boolean().optional().describe("Only open work orders past their due date"),
    dueFrom: day.optional(),
    dueTo: day.optional(),
    mine: z.boolean().optional().describe("Only work orders assigned to the signed-in person"),
    assigneeId: id.optional(),
    assetId: id.optional(),
    locationId: id.optional(),
    sort: z.enum(["priority", "dueDate", "newest"]).optional(),
    limit,
  }),
  allowed: () => true,
  run: async (input, zone) => {
    const statuses = input.overdue ? (input.status ?? OPEN_STATUSES).filter((s) => (OPEN_STATUSES as readonly string[]).includes(s)) : input.status;
    if (statuses?.length === 0) return found(0, []);
    const filters: FilterField[] = [
      ...wordFilters(input.text, ["title", "description", "customId"]),
      ...(statuses?.length ? [{ field: "status", operation: "in", values: statuses }] : []),
      ...(input.priority?.length ? [{ field: "priority", operation: "in", values: input.priority }] : []),
      ...(input.overdue ? [{ field: "dueDate", operation: "lt", value: new Date().toISOString() }] : []),
      ...(input.dueFrom ? [{ field: "dueDate", operation: "ge", value: startOfDay(Date.parse(input.dueFrom) / DAY, zone).toISOString() }] : []),
      ...(input.dueTo ? [{ field: "dueDate", operation: "lt", value: startOfDay(Date.parse(input.dueTo) / DAY + 1, zone).toISOString() }] : []),
      ...(input.assetId ? [{ field: "asset", operation: "eq", value: input.assetId }] : []),
      ...(input.locationId ? [{ field: "location", operation: "eq", value: input.locationId }] : []),
    ];
    const due = input.overdue || input.dueFrom || input.dueTo;
    const sortField = workOrderSortFields[input.sort ?? (due ? "dueDate" : "priority")];
    const criteria = searchCriteria.parse({
      filterFields: filters,
      sortField,
      direction: sortField === "priority" || sortField === "createdAt" ? "DESC" : "ASC",
      pageSize: input.limit,
    });
    const { criteria: expanded, scope } = await workOrderSearch(criteria);
    const extra = and(
      eq(workOrder.archived, false),
      input.mine ? assignedToMe() : undefined,
      input.assigneeId ? assignedToUser(input.assigneeId) : undefined,
    );
    const page = await searchPage(workOrder, workOrderFields, expanded, and(scope, extra));
    const rows = await orderedWorkOrders(page.content);
    return found(page.totalElements, rows.map((row) => workOrderCard(row, zone)));
  },
});

const getWorkOrder = tool({
  name: "get_work_order",
  description: "Show one work order by its id: details, tasks and the latest comments.",
  input: z.object({ id }),
  allowed: () => true,
  run: async ({ id: workOrderId }, zone) => {
    const row = await viewableWorkOrder(workOrderId);
    const shown = await workOrderShow(row.id);
    const tasks = await taskShows(await tasksOf({ workOrderId: row.id }));
    const comments = await db
      .select({ createdAt: comment.createdAt, content: comment.content })
      .from(comment)
      .where(and(eq(comment.workOrderId, row.id), inCompany(comment)))
      .orderBy(desc(comment.createdAt))
      .limit(10);
    const record = { ...shown, description: cut(row.description, 2000), feedback: cut(row.feedback, 1000) };
    return single(workOrderCard(row, zone), {
      record,
      tasks,
      comments: comments.map((c) => ({ createdAt: c.createdAt, content: c.content.slice(0, 500) })),
    });
  },
});

const findRequests = tool({
  name: "find_requests",
  description: "Find requests you may see.",
  input: z.object({
    text,
    status: z.array(z.enum(["PENDING", "APPROVED", "REJECTED"])).max(3).optional(),
    priority: z.array(z.enum(Priority)).max(4).optional(),
    assetId: id.optional(),
    locationId: id.optional(),
    limit,
  }),
  allowed: () => can("view", "REQUESTS"),
  run: async (input) => {
    const filters: FilterField[] = [
      ...wordFilters(input.text, ["title", "customId", "description"]),
      ...(input.status?.length ? [{ field: "status", operation: "in", values: input.status.map((s) => (s === "REJECTED" ? "CANCELLED" : s)) }] : []),
      ...(input.priority?.length ? [{ field: "priority", operation: "in", values: input.priority }] : []),
      ...(input.assetId ? [{ field: "asset", operation: "eq", value: input.assetId }] : []),
      ...(input.locationId ? [{ field: "location", operation: "eq", value: input.locationId }] : []),
    ];
    const expanded = await Promise.all(filters.map(expandLocations));
    const criteria = searchCriteria.parse({ filterFields: [], sortField: "createdAt", direction: "DESC", pageSize: input.limit });
    const stateFilters = expanded.filter((f) => f.field === "status" || f.field === "priority");
    const rest = expanded.filter((f) => f.field !== "status" && f.field !== "priority");
    const page = await searchPage(request, requestSearchFields, { ...criteria, filterFields: rest }, and(requestListScope(), requestStateWhere(stateFilters)));
    const rows = await db.select().from(request).where(inArray(request.id, page.content));
    const ordered = page.content.flatMap((rid) => rows.filter((r) => r.id === rid));
    return found(page.totalElements, ordered.map(requestCard));
  },
});

const getRequest = tool({
  name: "get_request",
  description: "Show one request by its id.",
  input: z.object({ id }),
  allowed: () => can("view", "REQUESTS"),
  run: async ({ id: requestId }) => {
    const row = await findOwned(request, requestId);
    if (!(await canViewRequest(row))) throw forbidden();
    const shown = await requestShow(row);
    return single(requestCard(row), { ...shown, description: cut(row.description, 2000) });
  },
});

const findAssets = tool({
  name: "find_assets",
  description: "Find assets. Without view access to assets, returns only names and ids.",
  input: z.object({
    text,
    status: z.array(z.enum(AssetStatus)).max(7).optional(),
    locationId: id.optional(),
    limit,
  }),
  allowed: () => can("view", "ASSETS") || can("create", "REQUESTS") || can("create", "WORK_ORDERS"),
  run: async (input) => {
    const full = can("view", "ASSETS");
    const where = and(
      inCompany(asset),
      eq(asset.archived, false),
      full ? visibleAssets() : undefined,
      ...wordsMatch(input.text, [asset.name, asset.customId, asset.barCode, asset.serialNumber, asset.model]),
      input.status?.length ? inArray(asset.status, input.status.map((s) => AssetStatus.indexOf(s))) : undefined,
      input.locationId ? eq(asset.locationId, input.locationId) : undefined,
    );
    const [rows, [{ n }]] = await Promise.all([
      db.select().from(asset).where(where).orderBy(asc(asset.name)).limit(input.limit),
      db.select({ n: count() }).from(asset).where(where),
    ]);
    if (!full) return { result: { total: n, records: rows.map((r) => ({ id: r.id, name: r.name, customId: r.customId })) } };
    return found(n, rows.map((row) => ({
      kind: "asset",
      id: row.id,
      ref: row.customId,
      title: row.name,
      status: enumName(AssetStatus, row.status),
      priority: null,
      date: null,
      context: row.model,
      stock: null,
      note: null,
    })));
  },
});

const getAsset = tool({
  name: "get_asset",
  description: "Show one asset by its id.",
  input: z.object({ id }),
  allowed: () => can("view", "ASSETS"),
  run: async ({ id: assetId }) => {
    const row = await viewableAsset(assetId);
    const shown = await assetReply(row);
    return single(
      {
        kind: "asset",
        id: row.id,
        ref: row.customId,
        title: row.name,
        status: enumName(AssetStatus, row.status),
        priority: null,
        date: null,
        context: row.model,
        stock: null,
        note: null,
      },
      shown,
    );
  },
});

const findParts = tool({
  name: "find_parts",
  description: "Find parts and their stock. Use lowStock for parts below their minimum.",
  input: z.object({ text, lowStock: z.boolean().optional(), limit }),
  allowed: () => can("view", "PARTS_AND_MULTIPARTS"),
  run: async (input) => {
    const where = and(
      inCompany(part),
      visibleParts(),
      ...wordsMatch(input.text, [part.name, part.barcode, part.description]),
      input.lowStock ? lt(part.quantity, part.minQuantity) : undefined,
    );
    const [rows, [{ n }]] = await Promise.all([
      db.select().from(part).where(where).orderBy(asc(part.name)).limit(input.limit),
      db.select({ n: count() }).from(part).where(where),
    ]);
    return found(n, rows.map((row) => ({
      kind: "part",
      id: row.id,
      ref: row.barcode,
      title: row.name,
      status: null,
      priority: null,
      date: null,
      context: row.area,
      stock: { quantity: row.quantity, min: row.minQuantity, unit: row.unit ?? "" },
      note: cut(row.description, 2000),
    })));
  },
});

const findLocations = tool({
  name: "find_locations",
  description: "Find locations. Without view access to locations, returns only names and ids.",
  input: z.object({ text, limit }),
  allowed: () => can("view", "LOCATIONS") || can("create", "REQUESTS") || can("create", "WORK_ORDERS"),
  run: async (input) => {
    const full = can("view", "LOCATIONS");
    const where = and(inCompany(location), full ? visibleLocations() : undefined, ...wordsMatch(input.text, [location.name, location.customId, location.address]));
    const [rows, [{ n }]] = await Promise.all([
      db.select().from(location).where(where).orderBy(asc(location.name)).limit(input.limit),
      db.select({ n: count() }).from(location).where(where),
    ]);
    if (!full) return { result: { total: n, records: rows.map((r) => ({ id: r.id, name: r.name, customId: r.customId })) } };
    return found(n, rows.map((row) => ({
      kind: "location",
      id: row.id,
      ref: row.customId,
      title: row.name,
      status: null,
      priority: null,
      date: null,
      context: row.address,
      stock: null,
      note: null,
    })));
  },
});

const findPeople = tool({
  name: "find_people",
  description: "Find people in the company who can be assigned work. Returns names and job titles only.",
  input: z.object({ text, limit }),
  allowed: () => true,
  run: async (input) => {
    const where = and(inCompany(ownUser), eq(ownUser.enabled, true), inArray(ownUser.roleId, workingRoleIds()), ...wordsMatch(input.text, [ownUser.firstName, ownUser.lastName, ownUser.jobTitle]));
    const [rows, [{ n }]] = await Promise.all([
      db.select().from(ownUser).where(where).orderBy(asc(ownUser.lastName)).limit(input.limit),
      db.select({ n: count() }).from(ownUser).where(where),
    ]);
    return { result: { total: n, records: rows.map((r) => ({ id: r.id, name: `${r.firstName} ${r.lastName}`, jobTitle: r.jobTitle })) } };
  },
});

const findMaintenances = tool({
  name: "find_preventive_maintenances",
  description: "Find preventive maintenance schedules, ordered by next due date.",
  input: z.object({ text, assetId: id.optional(), locationId: id.optional(), limit }),
  allowed: () => can("view", "PREVENTIVE_MAINTENANCES"),
  run: async (input, zone) => {
    const where = and(
      pmListScope(),
      ...wordsMatch(input.text, [preventiveMaintenance.name, preventiveMaintenance.title, preventiveMaintenance.customId, preventiveMaintenance.description]),
      input.assetId ? eq(preventiveMaintenance.assetId, input.assetId) : undefined,
      input.locationId ? eq(preventiveMaintenance.locationId, input.locationId) : undefined,
    );
    const [rows, [{ n }]] = await Promise.all([
      db.select().from(preventiveMaintenance).where(where).orderBy(asc(preventiveMaintenance.dueDate), asc(preventiveMaintenance.id)).limit(input.limit),
      db.select({ n: count() }).from(preventiveMaintenance).where(where),
    ]);
    return found(n, rows.map((row) => ({
      kind: "preventiveMaintenance",
      id: row.id,
      ref: row.customId,
      title: row.name ?? row.title,
      status: null,
      priority: enumName(Priority, row.priority) ?? "NONE",
      date: cardDay(row.dueDate, zone),
      context: null,
      stock: null,
      note: cut(row.description, 2000),
    })));
  },
});

const draftWorkOrder = tool({
  name: "draft_work_order",
  description: "Prepare a work order for the user to review. It is not saved; the user creates it.",
  input: draftInput,
  allowed: () => can("create", "WORK_ORDERS"),
  run: (input) => draftOutcome("workOrder", input),
});

const draftRequest = tool({
  name: "draft_request",
  description: "Prepare a request for the user to review. It is not saved; the user creates it.",
  input: draftInput,
  allowed: () => can("create", "REQUESTS"),
  run: (input) => draftOutcome("request", input),
});

const TOOLS: ToolDef[] = [
  findWorkOrders,
  getWorkOrder,
  findRequests,
  getRequest,
  findAssets,
  getAsset,
  findParts,
  findLocations,
  findPeople,
  findMaintenances,
  draftWorkOrder,
  draftRequest,
];

/** The tools this person may call, in the form the model API takes. */
export function assistantTools() {
  return TOOLS.filter((tool) => tool.allowed()).map((tool) => {
    const { $schema: _, ...parameters } = z.toJSONSchema(tool.input, { io: "input" });
    return { type: "function", function: { name: tool.name, description: tool.description, parameters } };
  });
}

/** Runs one call. Errors become the tool's result so the model can answer or try again. */
export async function runTool(name: string, args: string, timeZone: string): Promise<Outcome> {
  const tool = TOOLS.find((candidate) => candidate.name === name && candidate.allowed());
  if (!tool) return fail("Unknown tool.");
  let input: unknown;
  try {
    input = JSON.parse(args || "{}");
  } catch {
    return fail("Arguments are not valid JSON.");
  }
  try {
    return await tool.run(input, timeZone);
  } catch (error) {
    if (error instanceof HttpError) return fail(t("en-CA", error.key, error.params));
    logFailure(error, `ai tool ${name}`);
    return fail(t("en-CA", "ai.lookupFailed"));
  }
}
