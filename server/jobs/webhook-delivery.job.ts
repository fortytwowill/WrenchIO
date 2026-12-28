/** Sends one queued webhook. A non-2xx answer throws, so pg-boss retries it. */
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, webhookEndpoint } from "../db/index.ts";
import { open } from "../lib/secret-seal.ts";
import { type Delivery, postToTarget, resolveWebhookTarget } from "../lib/webhooks.ts";
import type { Job } from "./queue.ts";

async function deliver({ endpointId, event, deliveryId, body }: Delivery): Promise<void> {
  const [endpoint] = await db.select().from(webhookEndpoint).where(eq(webhookEndpoint.id, endpointId));
  if (!endpoint?.enabled) return;
  // Checked and connected to the same address: a second DNS answer is never used.
  const target = await resolveWebhookTarget(endpoint.url);
  const status = await postToTarget(
    target,
    {
      "content-type": "application/json",
      "x-webhook-signature": createHmac("sha256", open(endpoint.secret)).update(body).digest("hex"),
      "x-webhook-timestamp": String(Date.now()),
      "x-webhook-id": deliveryId,
      "x-webhook-event": event,
    },
    body,
    15_000,
  );
  // Redirects are not followed, so a 3xx answer is a failure, as before.
  if (status < 200 || status > 299) throw new Error(`Webhook ${endpointId} answered ${status}`);
  await db.update(webhookEndpoint).set({ lastTriggeredAt: new Date() }).where(eq(webhookEndpoint.id, endpointId));
}

export default {
  name: "webhook-delivery",
  // Slow receivers hold up their own company's deliveries, not everyone's.
  work: { localConcurrency: 10, localGroupConcurrency: 2 },
  handler: deliver,
} satisfies Job<Delivery>;
