/** Sends one queued webhook. A non-2xx answer throws, so pg-boss retries it. */
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, webhookEndpoint } from "../db/index.ts";
import { assertWebhookUrl, type Delivery } from "../lib/webhooks.ts";
import type { Job } from "./queue.ts";

async function deliver({ endpointId, event, deliveryId, body }: Delivery): Promise<void> {
  const [endpoint] = await db.select().from(webhookEndpoint).where(eq(webhookEndpoint.id, endpointId));
  if (!endpoint?.enabled) return;
  // shortcut: the host is resolved again by fetch, so a DNS answer that changes in between is not
  // caught (same as Java); pin the address if endpoints ever come from untrusted tenants.
  await assertWebhookUrl(endpoint.url);
  const response = await fetch(endpoint.url, {
    method: "POST",
    // Following a redirect would skip the address check.
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
    headers: {
      "content-type": "application/json",
      "x-webhook-signature": createHmac("sha256", endpoint.secret).update(body).digest("hex"),
      "x-webhook-timestamp": String(Date.now()),
      "x-webhook-id": deliveryId,
      "x-webhook-event": event,
    },
    body,
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Webhook ${endpointId} answered ${response.status}`);
  await db.update(webhookEndpoint).set({ lastTriggeredAt: new Date() }).where(eq(webhookEndpoint.id, endpointId));
}

export default { name: "webhook-delivery", handler: deliver } satisfies Job<Delivery>;
