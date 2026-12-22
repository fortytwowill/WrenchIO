/** `/work-order-request-configurations/:id` (Java WorkOrderRequestConfigurationController). */
import { asc, eq } from "drizzle-orm";
import { Router } from "express";
import { db, fieldConfiguration, workOrderRequestConfiguration } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { enumName, FieldType } from "../lib/enums.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { intParam } from "../lib/http.ts";

export const router = Router();

router.get("/work-order-request-configurations/:id", async (req, res) => {
  const [found] = await db.select().from(workOrderRequestConfiguration).where(eq(workOrderRequestConfiguration.id, intParam(req)));
  if (!found) throw notFound();
  if (found.companySettingsId !== actor().companySettings.id) throw forbidden();
  const fields = await db
    .select()
    .from(fieldConfiguration)
    .where(eq(fieldConfiguration.workOrderRequestConfigurationId, found.id))
    .orderBy(asc(fieldConfiguration.id));
  res.json({
    id: found.id,
    fieldConfigurations: fields.map((f) => ({ id: f.id, fieldName: f.fieldName, fieldType: enumName(FieldType, f.fieldType) })),
  });
});
