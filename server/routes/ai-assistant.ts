/** `/ai-assistant`: whether the assistant is on for this company, and one streamed chat turn. */
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient, requireSession } from "../auth/require-actor.ts";
import { config } from "../config.ts";
import { aiSetting, db } from "../db/index.ts";
import { answer, type HistoryTurn } from "../lib/ai-agent.ts";
import { actor } from "../lib/context.ts";
import { conflict, HttpError } from "../lib/errors.ts";
import { body } from "../lib/http.ts";
import { zTimeZone } from "../lib/inputs.ts";
import { orTooManyRequests, tryAssistantTurn } from "../lib/rate-limit.ts";
import { open } from "../lib/secret-seal.ts";
import { logFailure } from "../lib/sentry.ts";
import { localeOf, t } from "../i18n/index.ts";
import type { ChatEvent } from "../lib/ai-types.ts";

export const router = Router();

/** A turn may stop this long at the latest; the client then gets an error line. */
const TURN_TIMEOUT_MS = 120_000;
/** People with a turn in progress; a second turn from the same person is refused until the first ends. */
const answering = new Set<number>();

const card = z.object({
  kind: z.enum(["workOrder", "request", "asset", "part", "location", "preventiveMaintenance"]),
  id: z.number().int(),
  ref: z.string().max(255).nullish(),
  title: z.string().max(255),
});

const chatRequest = z
  .object({
    timeZone: zTimeZone,
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.string().max(4000),
          cards: z.array(card).max(20).optional(),
          draft: z.string().max(255).optional(),
        }),
      )
      .min(1)
      .max(20),
  })
  .refine((input) => input.messages.at(-1)?.role === "user" && !!input.messages.at(-1)?.content.trim(), {
    message: "The last message must be a question.",
  });

router.get("/ai-assistant", requireSession, requireClient, async (_req, res) => {
  const [setting] = await db.select().from(aiSetting).where(eq(aiSetting.companyId, actor().companyId)).limit(1);
  res.json({ enabled: !!setting?.enabled && !!setting.endpoint && !!setting.model && !!setting.apiKey });
});

router.post("/ai-assistant/chat", requireSession, requireClient, async (req, res) => {
  const input = body(req, chatRequest);
  const who = actor();
  if (config.RATE_LIMIT_ENABLED) await orTooManyRequests(tryAssistantTurn(who.id, who.companyId));
  const [setting] = await db.select().from(aiSetting).where(eq(aiSetting.companyId, who.companyId)).limit(1);
  if (!setting?.enabled || !setting.endpoint || !setting.model || !setting.apiKey) throw conflict("ai.notSetUp");
  let apiKey: string;
  try {
    apiKey = open(setting.apiKey);
  } catch {
    throw new HttpError(502, "ai.keyUnreadable");
  }
  if (answering.has(who.id)) throw new HttpError(429, "ai.busy");

  answering.add(who.id);
  const gone = new AbortController();
  const deadline = AbortSignal.timeout(TURN_TIMEOUT_MS);
  res.on("close", () => {
    if (!res.writableFinished) gone.abort();
  });
  try {
    const history: HistoryTurn[] = input.messages.map((m) => ({
      role: m.role,
      content: m.content,
      cards: m.cards?.map((c) => ({ ...c, ref: c.ref ?? null })),
      draft: m.draft,
    }));
    const events = answer({
      ai: { endpoint: setting.endpoint, model: setting.model, apiKey },
      history,
      timeZone: input.timeZone,
      signal: AbortSignal.any([gone.signal, deadline]),
    });
    // The first event is read before the headers go out, so a provider error keeps its HTTP status.
    let next: IteratorResult<ChatEvent>;
    try {
      next = await events.next();
    } catch (error) {
      if (deadline.aborted) throw new HttpError(504, "ai.timeout");
      throw error;
    }

    res.set({
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    const write = (event: ChatEvent) => res.write(`${JSON.stringify(event)}\n`);
    try {
      while (!next.done) {
        write(next.value);
        next = await events.next();
      }
      write({ type: "done" });
      res.end();
    } catch (error) {
      if (gone.signal.aborted) return;
      const failed = error instanceof HttpError ? error : undefined;
      if (!failed) logFailure(error, "ai assistant");
      const locale = localeOf(req);
      const message = deadline.aborted
        ? t(locale, "ai.timeout")
        : failed
          ? t(locale, failed.key, failed.params)
          : t(locale, "errors.unexpected");
      write({ type: "error", message });
      res.end();
    }
  } finally {
    answering.delete(who.id);
  }
});
