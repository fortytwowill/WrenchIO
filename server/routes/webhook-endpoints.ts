import { zRefs, zBool } from "../lib/inputs.ts";
import { randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import {
  company,
  db,
  type Tx,
  webhookEndpoint,
  webhookEndpointAssetStatuses,
  webhookEndpointPartFields,
  webhookEndpointWoFields,
  webhookEndpointWorkOrderCategories,
  webhookEndpointWorkOrderStatuses,
  workOrderCategory,
} from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { badRequest } from "../lib/errors.ts";
import { auditFields, byIds, categoryShow } from "../lib/dto.ts";
import { AssetStatus, PartField, StatusStatus, WebhookEvent, WOField } from "../lib/enums.ts";
import { setLinks, type Link } from "../services/links.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { open, seal } from "../lib/secret-seal.ts";
import { findOwned, inCompany, assertSettingsRefs } from "../lib/tenant.ts";
import { assertWebhookUrl, endpointFilters } from "../lib/webhooks.ts";

export const router = Router();

type Endpoint = typeof webhookEndpoint.$inferSelect;

/** Enough to tell which secret is in use; the whole one is shown only when it is made. */
const masked = (secret: string) => `••••${secret.slice(-4)}`;

async function show(rows: Endpoint[]) {
  const filters = await endpointFilters(rows.map((r) => r.id));
  const categories = await byIds(workOrderCategory, rows.flatMap((r) => filters(r.id).categoryIds));
  return rows.map((row) => {
    const f = filters(row.id);
    return {
      ...auditFields(row),
      url: row.url,
      secret: masked(open(row.secret)),
      code: null,
      enabled: row.enabled,
      event: row.event,
      lastTriggeredAt: row.lastTriggeredAt,
      assetStatuses: f.assetStatuses,
      workOrderStatuses: f.workOrderStatuses,
      workOrderCategories: f.categoryIds.map((id) => categoryShow(categories.get(id)!)),
      woFields: f.woFields,
      partFields: f.partFields,
      approved: row.approved,
      serialize: row.serialize ?? false,
    };
  });
}

const list = <const T extends readonly [string, ...string[]]>(values: T) =>
  z
    .array(z.enum(values))
    .nullish()
    .transform((chosen) => [...new Set(chosen ?? [])]);

const input = z.object({
  url: z.string().max(255),
  event: z.enum(WebhookEvent),
  assetStatuses: list(AssetStatus),
  workOrderStatuses: list(StatusStatus),
  workOrderCategories: zRefs,
  woFields: list(WOField),
  partFields: list(PartField),
  approved: z
    .boolean()
    .nullish()
    .transform((v) => v ?? null),
  serialize: zBool,
});
type Input = z.infer<typeof input>;

/** Change events always carry the record. */
const serialized = (event: WebhookEvent, wanted: boolean) => event.includes("_CHANGE") || wanted;

/** Replaces the filter lists the input names. */
async function saveFilters(tx: Tx, id: number, data: Partial<Input>) {
  const filter = (table: Link["table"], ref: string): Link => ({ table, owner: "webhookEndpointId", ref });
  await setLinks(filter(webhookEndpointAssetStatuses, "assetStatuses"), id, data.assetStatuses, tx);
  await setLinks(filter(webhookEndpointWorkOrderStatuses, "workOrderStatuses"), id, data.workOrderStatuses, tx);
  await setLinks(filter(webhookEndpointWoFields, "woFields"), id, data.woFields, tx);
  await setLinks(filter(webhookEndpointPartFields, "partFields"), id, data.partFields, tx);
  await setLinks(filter(webhookEndpointWorkOrderCategories, "workOrderCategoriesId"), id, data.workOrderCategories, tx);
}

const newSecret = () => `whsec_${randomBytes(32).toString("hex")}`;

/** Every webhook operation needs access to the settings. */
function assertSettings() {
  assertCan("view", "SETTINGS");
}

/** Of one company: an event queues a delivery to each. */
const MAX_ENDPOINTS = 100;

router.post("/webhook-endpoints", requireClient, async (req, res) => {
  const data = body(req, input);
  assertSettings();
  await assertWebhookUrl(data.url);
  await assertSettingsRefs(workOrderCategory, "workOrderCategories", data.workOrderCategories);
  const secret = newSecret();
  const saved = await db.transaction(async (tx) => {
    // Locked, so two requests cannot both take the last place.
    await tx.select({ id: company.id }).from(company).where(eq(company.id, actor().companyId)).for("update");
    if ((await tx.$count(webhookEndpoint, and(eq(webhookEndpoint.companyId, actor().companyId), eq(webhookEndpoint.enabled, true)))) >= MAX_ENDPOINTS)
      throw badRequest("notifications.webhookLimit", { max: MAX_ENDPOINTS });
    const [row] = await tx
      .insert(webhookEndpoint)
      .values({
        url: data.url,
        event: data.event,
        secret: seal(secret),
        serialize: serialized(data.event, data.serialize),
        approved: data.approved,
        companyId: actor().companyId,
        ...createdByActor(),
      })
      .returning();
    await saveFilters(tx, row!.id, data);
    return row!;
  });
  res.json({ ...(await show([saved]))[0]!, secret });
});

router.get("/webhook-endpoints", requireClient, async (_req, res) => {
  assertSettings();
  const rows = await db
    .select()
    .from(webhookEndpoint)
    .where(and(inCompany(webhookEndpoint), eq(webhookEndpoint.enabled, true)))
    .orderBy(asc(webhookEndpoint.id));
  res.json(await show(rows));
});

router.patch("/webhook-endpoints/:id/rotate-secret", requireClient, async (req, res) => {
  assertSettings();
  const row = await findOwned(webhookEndpoint, intParam(req));
  const secret = newSecret();
  await db.update(webhookEndpoint).set({ secret: seal(secret), ...updatedByActor() }).where(eq(webhookEndpoint.id, row.id));
  res.json(ok(secret));
});

router.patch("/webhook-endpoints/:id", requireClient, async (req, res) => {
  const data = patchBody(req, input);
  assertSettings();
  const row = await findOwned(webhookEndpoint, intParam(req));
  if (data.url !== undefined) await assertWebhookUrl(data.url);
  await assertSettingsRefs(workOrderCategory, "workOrderCategories", data.workOrderCategories);
  const saved = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(webhookEndpoint)
      .set({
        url: data.url,
        event: data.event,
        serialize: serialized(data.event ?? (row.event as WebhookEvent), data.serialize ?? row.serialize ?? false),
        approved: data.approved,
        ...updatedByActor(),
      })
      .where(eq(webhookEndpoint.id, row.id))
      .returning();
    await saveFilters(tx, row.id, data);
    return updated!;
  });
  res.json((await show([saved]))[0]);
});

router.delete("/webhook-endpoints/:id", requireClient, async (req, res) => {
  assertSettings();
  const row = await findOwned(webhookEndpoint, intParam(req));
  await db.delete(webhookEndpoint).where(eq(webhookEndpoint.id, row.id));
  res.json(ok(t(actor().locale, "notifications.webhookDeleted")));
});
