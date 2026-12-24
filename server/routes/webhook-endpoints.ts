import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import {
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
import { auditFields, byIds } from "../lib/dto.ts";
import { AssetStatus, PartField, StatusStatus, WebhookEvent, WOField } from "../lib/enums.ts";
import { badRequest } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { open, seal } from "../lib/secret-seal.ts";
import { findOwned, inCompany, refId } from "../lib/tenant.ts";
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
      workOrderCategories: f.categoryIds.map((id) => {
        const c = categories.get(id)!;
        return { ...auditFields(c), name: c.name, description: c.description, demo: c.isDemo };
      }),
      woFields: f.woFields,
      partFields: f.partFields,
      approved: row.approved,
      serialize: row.serialize ?? false,
    };
  });
}

const list = <const T extends readonly [string, ...string[]]>(values: T) => z.array(z.enum(values)).nullish();

const input = z.object({
  url: z.string().max(255),
  event: z.enum(WebhookEvent),
  assetStatuses: list(AssetStatus),
  workOrderStatuses: list(StatusStatus),
  workOrderCategories: z.array(z.union([z.number(), z.object({ id: z.number() })])).nullish(),
  woFields: list(WOField),
  partFields: list(PartField),
  approved: z.boolean().nullish(),
  serialize: z.boolean().nullish(),
});
type Input = z.infer<typeof input>;

/** POST and PATCH answer with the lists as sent: Java echoes an omitted one as null, not []. */
async function showSaved(row: Endpoint, data: Input) {
  const [shown] = await show([row]);
  return {
    ...shown!,
    assetStatuses: data.assetStatuses == null ? null : shown!.assetStatuses,
    workOrderStatuses: data.workOrderStatuses == null ? null : shown!.workOrderStatuses,
    workOrderCategories: data.workOrderCategories == null ? null : shown!.workOrderCategories,
    woFields: data.woFields == null ? null : shown!.woFields,
    partFields: data.partFields == null ? null : shown!.partFields,
  };
}

/** Categories hang off the company settings, not the company. */
async function categoryIds(data: Input): Promise<number[]> {
  const ids = [...new Set((data.workOrderCategories ?? []).map((c) => refId(c)!))];
  if (!ids.length) return ids;
  const found = await db
    .select({ id: workOrderCategory.id })
    .from(workOrderCategory)
    .where(and(inArray(workOrderCategory.id, ids), eq(workOrderCategory.companySettingsId, actor().companySettings.id)));
  if (found.length !== ids.length) throw badRequest("errors.invalidReference", { field: "workOrderCategories" });
  return ids;
}

/** Replaces the endpoint's filter lists. */
async function saveFilters(tx: Tx, id: number, data: Input, categories: number[]) {
  const children = [
    webhookEndpointAssetStatuses,
    webhookEndpointWorkOrderStatuses,
    webhookEndpointWoFields,
    webhookEndpointPartFields,
    webhookEndpointWorkOrderCategories,
  ];
  for (const child of children) await tx.delete(child).where(eq(child.webhookEndpointId, id));
  const webhookEndpointId = id;
  if (data.assetStatuses?.length)
    await tx.insert(webhookEndpointAssetStatuses).values(data.assetStatuses.map((assetStatuses) => ({ webhookEndpointId, assetStatuses })));
  if (data.workOrderStatuses?.length)
    await tx.insert(webhookEndpointWorkOrderStatuses).values(data.workOrderStatuses.map((workOrderStatuses) => ({ webhookEndpointId, workOrderStatuses })));
  if (data.woFields?.length)
    await tx.insert(webhookEndpointWoFields).values(data.woFields.map((woFields) => ({ webhookEndpointId, woFields })));
  if (data.partFields?.length)
    await tx.insert(webhookEndpointPartFields).values(data.partFields.map((partFields) => ({ webhookEndpointId, partFields })));
  if (categories.length)
    await tx.insert(webhookEndpointWorkOrderCategories).values(categories.map((workOrderCategoriesId) => ({ webhookEndpointId, workOrderCategoriesId })));
}

const newSecret = () => `whsec_${randomBytes(32).toString("hex")}`;

/** Every webhook operation needs access to the settings. */
function assertSettings() {
  assertCan("view", "SETTINGS");
}

router.post("/webhook-endpoints", requireClient, async (req, res) => {
  const data = body(req, input);
  assertSettings();
  await assertWebhookUrl(data.url);
  const categories = await categoryIds(data);
  const secret = newSecret();
  const saved = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(webhookEndpoint)
      .values({
        url: data.url,
        event: data.event,
        secret: seal(secret),
        // Change events always carry the record.
        serialize: data.event.includes("_CHANGE") || (data.serialize ?? false),
        approved: data.approved ?? null,
        companyId: actor().companyId,
        ...createdByActor(),
      })
      .returning();
    await saveFilters(tx, row!.id, data, categories);
    return row!;
  });
  res.json({ ...(await showSaved(saved, data)), secret });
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

/** As in Java, a PATCH replaces every field it can carry. */
router.patch("/webhook-endpoints/:id", requireClient, async (req, res) => {
  const data = body(req, input);
  assertSettings();
  const row = await findOwned(webhookEndpoint, intParam(req));
  await assertWebhookUrl(data.url);
  const categories = await categoryIds(data);
  const saved = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(webhookEndpoint)
      .set({
        url: data.url,
        event: data.event,
        serialize: data.serialize ?? false,
        approved: data.approved ?? null,
        ...updatedByActor(),
      })
      .where(eq(webhookEndpoint.id, row.id))
      .returning();
    await saveFilters(tx, row.id, data, categories);
    return updated!;
  });
  res.json(await showSaved(saved, data));
});

router.delete("/webhook-endpoints/:id", requireClient, async (req, res) => {
  assertSettings();
  const row = await findOwned(webhookEndpoint, intParam(req));
  await db.delete(webhookEndpoint).where(eq(webhookEndpoint.id, row.id));
  res.json(ok(t(actor().locale, "notifications.webhookDeleted")));
});
