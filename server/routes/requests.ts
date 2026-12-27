/** `/requests` (Java RequestController), including the public portal submission. */
import { and, count, eq, gt, inArray, isNull, like, notExists, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { limitAnonymous, requireClient } from "../auth/require-actor.ts";
import { config } from "../config.ts";
import { CLAIM_MS } from "../jobs/portal-upload-cleanup.job.ts";
import { asset, company, companySettings, db, systemDb, file, generalPreferences, location, request, requestCustomers, requestFiles, requestPortal, requestPortalField } from "../db/index.ts";
import { linked } from "../services/links.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { AssetStatus, Language } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan, assertCanDelete, can } from "../lib/permissions.ts";
import { searchCriteria, searchPage } from "../lib/search.ts";
import { assertAttachable, assertRefs, findOwned } from "../lib/tenant.ts";
import { localeFromTag } from "../../src/i18n/locales.ts";
import { t } from "../i18n/index.ts";
import { setCustomFieldValues } from "../services/custom-fields.ts";
import { assertBaseRefs, baseColumns, baseShape, idsOf, ref, workers } from "../services/planning-base.ts";
import { listedCompanies } from "../services/preventive-maintenances.ts";
import {
  approveRequest,
  assignedByRequest,
  cancelRequest,
  canViewRequest,
  createRequest,
  requestSearchFields,
  requestShow,
  requestShows,
  requestStateWhere,
  writeRequestLinks,
} from "../services/requests.ts";
import { cleanText } from "../services/sanitize.ts";
import { workOrderShow } from "../services/work-order-dto.ts";
import { expandLocations } from "../services/work-order-search.ts";
import { asCompanies } from "../db/scope.ts";

export const router = Router();
export const publicRouter = Router();

const requestInput = z.object({ ...baseShape, contact: z.string().max(255).nullish(), audioDescription: ref });

router.post("/requests/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  const who = actor();
  if (!who.isSuperAdmin) assertCan("view", "REQUESTS");
  const filters = await Promise.all(criteria.filterFields.map(expandLocations));
  const scope = who.isSuperAdmin
    ? undefined
    : and(inArray(request.companyId, listedCompanies()), can("viewOther", "REQUESTS") ? undefined : eq(request.createdBy, who.id));
  const found = await searchPage(
    request,
    requestSearchFields,
    { ...criteria, filterFields: filters.filter((f) => f.field !== "status" && f.field !== "priority") },
    and(scope, requestStateWhere(filters)),
  );
  const rows = found.content.length ? await db.select().from(request).where(inArray(request.id, found.content)) : [];
  res.json({ ...found, content: await requestShows(found.content.map((id) => rows.find((r) => r.id === id)!)) });
});

router.get("/requests/pending", async (_req, res) => {
  assertCan("view", "REQUESTS");
  const [row] = await db
    .select({ n: count() })
    .from(request)
    .where(and(eq(request.companyId, actor().companyId), isNull(request.workOrderId), eq(request.cancelled, false)));
  res.json(ok(String(row!.n)));
});

router.get("/requests/:id", async (req, res) => {
  const row = await findOwned(request, intParam(req));
  if (!(await canViewRequest(row))) throw forbidden();
  res.json(await requestShow(row));
});

router.post("/requests", requireClient, async (req, res) => {
  assertCan("create", "REQUESTS");
  const input = body(req, requestInput);
  await assertBaseRefs(input);
  await assertRefs(file, "audioDescription", input.audioDescription);
  await assertAttachable([input.image, input.audioDescription, ...(input.files ?? [])]);
  const who = actor();
  const columns = baseColumns(input);
  const row = await createRequest(
    {
      values: {
        ...columns,
        title: columns.title!,
        contact: cleanText(input.contact ?? null),
        audioDescriptionId: input.audioDescription?.id ?? null,
        ...createdByActor(),
      },
      links: { assignedTo: idsOf(input.assignedTo), customers: idsOf(input.customers), files: idsOf(input.files) },
      customFields: input.customFields ?? [],
    },
    { id: who.companyId, settingsId: who.companySettings.id },
    `${who.firstName} ${who.lastName}`,
    who.locale,
  );
  res.json(await requestShow(await findOwned(request, row.id)));
});

router.patch("/requests/:id", requireClient, async (req, res) => {
  const row = await findOwned(request, intParam(req));
  if (row.workOrderId !== null) throw new HttpError(406, "planning.patchApprovedRequest");
  const assigned = (await assignedByRequest([row.id])).get(row.id) ?? [];
  const who = actor();
  // Java also let the people the request is assigned to edit it.
  if (!can("editOther", "REQUESTS") && row.createdBy !== who.id && !(await workers(row, assigned)).includes(who.id)) {
    throw forbidden();
  }
  const input = body(req, requestInput);
  const held = { table: requestCustomers, owner: "requestId", ref: "customersId" };
  await assertBaseRefs(input, (await linked(held, [row.id])).get(row.id));
  await assertRefs(file, "audioDescription", input.audioDescription);
  const attached = await db.select({ id: requestFiles.filesId }).from(requestFiles).where(eq(requestFiles.requestId, row.id));
  await assertAttachable(
    [input.image, input.audioDescription, ...(input.files ?? [])],
    [row.imageId, row.audioDescriptionId, ...attached.map((f) => f.id)],
  );
  await db.transaction(async (tx) => {
    const columns = baseColumns(input);
    await tx
      .update(request)
      .set({
        ...columns,
        title: columns.title!,
        contact: cleanText(input.contact ?? null),
        audioDescriptionId: input.audioDescription?.id ?? null,
        ...updatedByActor(),
      })
      .where(eq(request.id, row.id));
    await writeRequestLinks(tx, row.id, { assignedTo: idsOf(input.assignedTo), customers: idsOf(input.customers), files: idsOf(input.files) });
    if (input.customFields?.length) await setCustomFieldValues("WORK_ORDER", "requestId", row.id, input.customFields, tx);
  });
  res.json(await requestShow(await findOwned(request, row.id)));
});

/** Whoever manages settings, or a limited administrator, and may edit other people's requests. */
function assertDecides(): void {
  if (!can("view", "SETTINGS") && actor().role.code !== "LIMITED_ADMIN") throw forbidden();
  assertCan("editOther", "REQUESTS");
}

router.patch("/requests/:id/approve", requireClient, async (req, res) => {
  assertDecides();
  // Approval makes a work order.
  assertCan("create", "WORK_ORDERS");
  const { assetStatus } = body(req, z.object({ assetStatus: z.enum(AssetStatus).nullish() }));
  res.json(await workOrderShow(await approveRequest(intParam(req), assetStatus ?? null, false)));
});

router.patch("/requests/:id/cancel", requireClient, async (req, res) => {
  assertDecides();
  if (typeof req.query.reason !== "string") throw badRequest("errors.invalidField", { field: "reason" });
  res.json(await requestShow(await cancelRequest(intParam(req), req.query.reason)));
});

router.delete("/requests/:id", requireClient, async (req, res) => {
  const row = await findOwned(request, intParam(req));
  assertCanDelete("REQUESTS", row.createdBy);
  await db.transaction(async (tx) => {
    await writeRequestLinks(tx, row.id, { assignedTo: [], customers: [], files: [] });
    await tx.delete(request).where(eq(request.id, row.id));
  });
  res.json(ok("Deleted successfully"));
});

/**
 * What an anonymous submitter may set. Java accepted the whole request, which let anyone attach the
 * company's users, teams and private files and read them back in the reply.
 */
const portalInput = z.object({
  title: baseShape.title,
  description: baseShape.description,
  contact: z.string().max(255).nullish(),
  priority: baseShape.priority,
  dueDate: baseShape.dueDate,
  asset: ref,
  location: ref,
  image: ref,
  files: z.array(z.object({ id: z.number().int() })).max(20).nullish(),
  audioDescription: ref,
});

/** Only files uploaded through this portal lately, not yet part of a request. */
async function assertPortalFiles(ids: number[], companyId: number, uuid: string): Promise<void> {
  if (!ids.length) return;
  const rows = await db
    .select({ id: file.id })
    .from(file)
    .where(
      and(
        inArray(file.id, ids),
        eq(file.companyId, companyId),
        isNull(file.createdBy),
        eq(file.hidden, true),
        gt(file.createdAt, new Date(Date.now() - CLAIM_MS)),
        // Storage keys flatten the upload folder `company N/request-portal/<uuid>` into one segment.
        like(file.path, `%request-portal_${uuid}/%`),
        notExists(
          db
            .select({ x: sql`1` })
            .from(request)
            .where(or(eq(request.imageId, file.id), eq(request.audioDescriptionId, file.id), sql`exists (select 1 from request_files rf where rf.request_id = ${request.id} and rf.files_id = ${file.id})`)),
        ),
      ),
    );
  if (rows.length !== ids.length) throw badRequest("errors.invalidReference", { field: "files" });
}

async function assertPortalRefs(companyId: number, assetId: number | null, locationId: number | null): Promise<void> {
  if (assetId !== null) {
    const [found] = await db.select({ id: asset.id }).from(asset).where(and(eq(asset.id, assetId), eq(asset.companyId, companyId)));
    if (!found) throw badRequest("errors.invalidReference", { field: "asset" });
  }
  if (locationId !== null) {
    const [found] = await db.select({ id: location.id }).from(location).where(and(eq(location.id, locationId), eq(location.companyId, companyId)));
    if (!found) throw badRequest("errors.invalidReference", { field: "location" });
  }
}

async function portalCompany(companyId: number) {
  const [row] = await db
    .select({ settingsId: companySettings.id, language: generalPreferences.language })
    .from(company)
    .innerJoin(companySettings, eq(companySettings.id, company.companySettingsId))
    .innerJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
    .where(eq(company.id, companyId));
  return { settingsId: row!.settingsId, locale: localeFromTag(row!.language === null ? null : Language[row!.language]) };
}

/** Only when the installation has a key; the portal then sends a token from the invisible challenge. */
async function verifyRecaptcha(token: unknown): Promise<void> {
  const secret = config.RECAPTCHA_SECRET_KEY;
  if (!secret) return;
  if (typeof token !== "string" || !token) throw new HttpError(406, "planning.recaptchaMissing");
  const response = await fetch("https://www.google.com/recaptcha/api/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret, response: token }),
    signal: AbortSignal.timeout(10_000),
  });
  const result = z.object({ success: z.boolean() }).safeParse(await response.json());
  if (!result.data?.success) throw badRequest("planning.recaptchaFailed");
}

publicRouter.post("/requests/portal/:uuid", limitAnonymous, async (req, res) => {
  await verifyRecaptcha(req.query.recaptchaToken);
  const [portal] = await systemDb.select().from(requestPortal).where(eq(requestPortal.uuid, String(req.params.uuid)));
  if (!portal) throw notFound("planning.portalNotFound");
  // Anonymous: from here on, the portal company's rows only.
  await asCompanies([portal.companyId], async () => {
    const input = body(req, portalInput);
    const companyId = portal.companyId;
    const fileIds = idsOf(input.files);
    const attached = [...new Set([...fileIds, ...[input.image?.id, input.audioDescription?.id].filter((id) => id !== undefined)])];
    await assertPortalFiles(attached, companyId, portal.uuid);

    // Only an asset or location field lets the submitter pick one; a fixed choice in that field wins.
    const fields = await db.select().from(requestPortalField).where(eq(requestPortalField.requestPortalId, portal.id));
    const assetField = fields.find((f) => f.type === "ASSET");
    const locationField = fields.find((f) => f.type === "LOCATION");
    const assetId = assetField ? (assetField.assetId ?? input.asset?.id ?? null) : null;
    const locationId = locationField ? (locationField.locationId ?? input.location?.id ?? null) : null;
    await assertPortalRefs(companyId, assetId, locationId);

    const { settingsId, locale } = await portalCompany(companyId);
    const columns = baseColumns({ ...input, estimatedDuration: 0 });
    const row = await createRequest(
      {
        values: {
          ...columns,
          title: columns.title!,
          assetId,
          locationId,
          contact: cleanText(input.contact ?? null),
          audioDescriptionId: input.audioDescription?.id ?? null,
          requestPortalId: portal.id,
        },
        links: { assignedTo: [], customers: [], files: fileIds },
        customFields: [],
      },
      { id: companyId, settingsId },
      input.contact?.trim() ? cleanText(input.contact) : t(locale, "planning.someone"),
      locale,
    );
    // The sender is anonymous: the full record names the people a workflow assigned.
    res.json({ id: row.id });
  });
});
