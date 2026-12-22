import { Router, type Request } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { idRef } from "../services/work-order-input.ts";
import { sendReport, storedReport, workOrderPdf, type ReportConfig } from "../services/work-order-report.ts";

export const router = Router();

/** Every section is included unless the caller turns it off. */
const section = z.boolean().default(true);
const reportConfig = z.object({
  cost: section,
  comments: section,
  tasks: section,
  workOrderHistory: section,
  estimatedTime: section,
  locationAddress: section,
  priority: section,
  workOrderInformation: section,
  relations: section,
  files: section,
  signature: section,
});

const configOf = (req: Request): ReportConfig => body(req, reportConfig);

router.get("/work-orders/report/:id", requireClient, async (req, res) => {
  res.json(ok(await storedReport(intParam(req), reportConfig.parse({}))));
});

router.post("/work-orders/report/:id", requireClient, async (req, res) => {
  res.json(ok(await storedReport(intParam(req), configOf(req))));
});

router.post("/work-orders/report/:id/stream", requireClient, async (req, res) => {
  const pdf = await workOrderPdf(intParam(req), configOf(req));
  res.type("application/pdf").set("Content-Disposition", 'attachment; filename="Work Order Report.pdf"').send(pdf);
});

router.post("/work-orders/:id/report/send", requireClient, async (req, res) => {
  const input = body(
    req,
    z.object({ customers: z.array(idRef), config: reportConfig.nullish(), message: z.string().nullish() }),
  );
  await sendReport(
    intParam(req),
    input.customers.map((c) => c.id),
    input.config ?? reportConfig.parse({}),
    input.message ?? null,
  );
  res.json(ok("Report sent successfully"));
});
