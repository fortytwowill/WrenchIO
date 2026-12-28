import { Router } from "express";
import { requireClient } from "../auth/require-actor.ts";
import { actor } from "../lib/context.ts";
import type { PermissionEntity } from "../lib/enums.ts";
import { assertCan } from "../lib/permissions.ts";
import { objectKey, putObject, signedUrl } from "../lib/storage.ts";
import { EXPORT_ENTITIES, exportCsv, type ExportEntity } from "../services/csv-export.ts";

export const router = Router();

const PERMISSION: Record<ExportEntity, PermissionEntity> = {
  "work-orders": "WORK_ORDERS",
  assets: "ASSETS",
  locations: "LOCATIONS",
  parts: "PARTS_AND_MULTIPARTS",
  meters: "METERS",
  "preventive-maintenances": "PREVENTIVE_MAINTENANCES",
  "part-transactions": "PARTS_AND_MULTIPARTS",
  "costs-times": "WORK_ORDERS",
};

// Java answered at once and pushed the file URL over a websocket; here the URL is the reply.
for (const entity of EXPORT_ENTITIES) {
  router.get(`/export/${entity}`, requireClient, async (_req, res) => {
    assertCan("view", PERMISSION[entity]);
    assertCan("viewOther", PERMISSION[entity]);
    // This one has a column of hourly rates.
    if (entity === "costs-times") {
      assertCan("view", "PEOPLE_AND_TEAMS");
      assertCan("viewOther", "PEOPLE_AND_TEAMS");
    }
    const { fileName, content } = await exportCsv(entity);
    const key = objectKey(fileName, `${actor().companyId}/exports/${crypto.randomUUID()}/${entity}`);
    await putObject(key, new TextEncoder().encode(content), "text/csv; charset=utf-8");
    res.json({ success: true, message: signedUrl(key) });
  });
}
