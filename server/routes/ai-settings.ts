/** `/ai-assistant/settings`: the company's OpenAI-compatible address, model and key. The key is write-only. */
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient, requireSession } from "../auth/require-actor.ts";
import { aiSetting, db } from "../db/index.ts";
import { endpointProblem } from "../lib/ai-provider.ts";
import { updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { badRequest } from "../lib/errors.ts";
import { body } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { seal } from "../lib/secret-seal.ts";

export const router = Router();

const settingsInput = z.object({
  enabled: z.boolean(),
  endpoint: z.string().trim().max(500),
  model: z.string().trim().max(200),
  apiKey: z
    .string()
    .trim()
    .max(500)
    .regex(/^[\x21-\x7e]*$/)
    .optional(),
});

router.get("/ai-assistant/settings", requireSession, requireClient, async (_req, res) => {
  assertCan("view", "SETTINGS");
  const [row] = await db.select().from(aiSetting).where(eq(aiSetting.companyId, actor().companyId)).limit(1);
  res.json({ enabled: row?.enabled ?? false, endpoint: row?.endpoint ?? "", model: row?.model ?? "", apiKeyConfigured: !!row?.apiKey });
});

router.put("/ai-assistant/settings", requireSession, requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const input = body(req, settingsInput);
  if (input.endpoint) {
    const problem = endpointProblem(input.endpoint);
    if (problem) throw badRequest(problem);
  }
  if (input.enabled && (!input.endpoint || !input.model)) throw badRequest("ai.invalidSettings");

  const who = actor();
  const [current] = await db.select().from(aiSetting).where(eq(aiSetting.companyId, who.companyId)).limit(1);
  // A saved key goes only with the address it was entered for; a changed address needs the key again.
  const sameAddress = !!current && current.endpoint === input.endpoint;
  const apiKey = input.apiKey ? seal(input.apiKey, 1024) : sameAddress ? current.apiKey : "";
  if (input.enabled && !apiKey) throw badRequest(current?.apiKey ? "ai.keyForNewAddress" : "ai.apiKeyRequired");

  const values = {
    enabled: input.enabled,
    endpoint: input.endpoint,
    model: input.model,
    apiKey,
    ...updatedByActor(),
    updatedAt: new Date(),
  };
  const [saved] = await db
    .insert(aiSetting)
    .values({ companyId: who.companyId, ...values })
    .onConflictDoUpdate({ target: aiSetting.companyId, set: values })
    .returning();
  res.json({ enabled: saved!.enabled, endpoint: saved!.endpoint, model: saved!.model, apiKeyConfigured: !!saved!.apiKey });
});
