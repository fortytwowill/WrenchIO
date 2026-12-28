/** `/requests` (Java RequestController), including the public portal submission. */
import { and, count, eq, gt, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { limitAnonymous, requireClient } from "../auth/require-actor.ts";
import { config } from "../config.ts";
import { asset, company, companySettings, db, systemDb, file, generalPreferences, location, request, requestPortal, requestPortalField } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { AssetStatus } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan, assertCanDelete, can } from "../lib/permissions.ts";
import { PORTAL_CLAIM_MS, uploadedThrough, zPortalUpload } from "../lib/portal-uploads.ts";
import { searchCriteria, searchRows } from "../lib/search.ts";
import { assertAttachable, assertRefs, findOwned } from "../lib/tenant.ts";
import { localeOfLanguage } from "../lib/recipients.ts";
import { t } from "../i18n/index.ts";
import { setCustomFieldValues } from "../services/custom-fields.ts";
import { assertBaseRefs, baseColumns, baseLinks, baseShape, writeBaseLinks } from "../services/planning-base.ts";
import { approveRequest, cancelRequest, canViewRequest, createRequest, requestListScope, requestSearchFields, requestShow, requestShows, requestStateWhere, worksOnRequest } from "../services/requests.ts";
import { cleanText } from "../services/sanitize.ts";
import { workOrderShow } from "../services/work-order-dto.ts";
import { expandLocations } from "../services/work-order-search.ts";
import { asCompanies } from "../db/scope.ts";
import { zShort, zRef, complete } from "../lib/inputs.ts";

export const router = Router();
export const publicRouter = Router();

const requestInput = z.object({ ...baseShape, contact: zShort, audioDescription: zRef });
type RequestInput = z.infer<typeof requestInput>;

const columns = (input: Partial<RequestInput>) => ({
  ...baseColumns(input),
  contact: cleanText(input.contact),
  audioDescriptionId: input.audioDescription,
});

router.post("/requests/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  if (!actor().isSuperAdmin) assertCan("view", "REQUESTS");
  const filters = await Promise.all(criteria.filterFields.map(expandLocations));
  const rest = { ...criteria, filterFields: filters.filter((f) => f.field !== "status" && f.field !== "priority") };
  res.json(await searchRows(request, requestSearchFields, rest, and(requestListScope(), requestStateWhere(filters)), requestShows));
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
  await assertAttachable([input.audioDescription]);
  const who = actor();
  const row = await createRequest(
    {
      values: { ...complete(columns(input)), ...createdByActor() },
      links: input,
      customFields: input.customFields,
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
  // The people the request is assigned to may edit it too.
  if (!can("editOther", "REQUESTS") && row.createdBy !== actor().id && !(await worksOnRequest(row))) throw forbidden();
  const input = patchBody(req, requestInput);
  await assertBaseRefs(input, { links: baseLinks.request, row });
  await assertRefs(file, "audioDescription", input.audioDescription);
  await assertAttachable([input.audioDescription], [row.audioDescriptionId]);
  await db.transaction(async (tx) => {
    await tx
      .update(request)
      .set({ ...columns(input), ...updatedByActor() })
      .where(eq(request.id, row.id));
    await writeBaseLinks(tx, baseLinks.request, row.id, input);
    await setCustomFieldValues("WORK_ORDER", "requestId", row.id, input.customFields, tx);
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
  await db.delete(request).where(eq(request.id, row.id));
  res.json(ok("Deleted successfully"));
});

const zPortalFile = zPortalUpload.nullish().transform((id) => id ?? null);
/** What an anonymous submitter may set: never the company's users, teams or private files. */
const portalInput = z.object({
  title: baseShape.title,
  description: baseShape.description,
  contact: zShort,
  priority: baseShape.priority,
  dueDate: baseShape.dueDate,
  asset: zRef,
  location: zRef,
  image: zPortalFile,
  files: z.array(zPortalUpload).max(20).nullish(),
  audioDescription: zPortalFile,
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
        gt(file.createdAt, new Date(Date.now() - PORTAL_CLAIM_MS)),
        uploadedThrough(uuid),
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
  return { settingsId: row!.settingsId, locale: localeOfLanguage(row!.language) };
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
    const attached = [...new Set([...(input.files ?? []), input.image, input.audioDescription])].filter((id) => id !== null);
    await assertPortalFiles(attached, companyId, portal.uuid);

    // Only an asset or location field lets the submitter pick one; a fixed choice in that field wins.
    const fields = await db.select().from(requestPortalField).where(eq(requestPortalField.requestPortalId, portal.id));
    const assetField = fields.find((f) => f.type === "ASSET");
    const locationField = fields.find((f) => f.type === "LOCATION");
    const assetId = assetField ? (assetField.assetId ?? input.asset) : null;
    const locationId = locationField ? (locationField.locationId ?? input.location) : null;
    await assertPortalRefs(companyId, assetId, locationId);

    const { settingsId, locale } = await portalCompany(companyId);
    const row = await createRequest(
      {
        values: {
          ...columns({ ...input, files: undefined }),
          title: cleanText(input.title),
          estimatedDuration: 0,
          requiredSignature: false,
          assetId,
          locationId,
          requestPortalId: portal.id,
        },
        links: { files: input.files ?? [] },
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
