/** Outbound webhooks: URL checks and queueing. Delivery is `server/jobs/webhook-delivery.job.ts`. */
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, type LookupFunction, isIP } from "node:net";
import { and, eq, inArray } from "drizzle-orm";
import {
  db,
  webhookEndpoint,
  webhookEndpointAssetStatuses,
  webhookEndpointPartFields,
  webhookEndpointWoFields,
  webhookEndpointWorkOrderCategories,
  webhookEndpointWorkOrderStatuses,
} from "../db/index.ts";
import { enqueue } from "../jobs/queue.ts";
import type { WebhookEvent } from "./enums.ts";
import { badRequest } from "./errors.ts";
import { logFailure } from "./sentry.ts";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(address, prefix, "ipv4");
// An IPv4 address written as ::ffff:a.b.c.d is held to the IPv4 rules above. The other ways to carry one
// inside IPv6 (compatible, translated, NAT64, Teredo, 6to4) are closed whole: no public receiver needs them.
for (const [address, prefix] of [
  ["::", 96],
  ["::ffff:0:0:0", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2001::", 32],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const)
  blocked.addSubnet(address, prefix, "ipv6");

/** Whether a webhook may connect here. */
export const isPublicAddress = (address: string): boolean => !blocked.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");

export const pinnedLookup = (address: string, family: 4 | 6): LookupFunction => (_host, options, callback) => {
  if (options.all) callback(null, [{ address, family }]);
  else callback(null, address, family);
};

/** A URL that passed the check, with the address the check approved. */
export interface WebhookTarget {
  url: URL;
  address: string;
  family: 4 | 6;
}

/**
 * WebhookUrlValidator: http(s) only, and every address the host resolves to must be public.
 * The connection goes to the first approved address (see `postToTarget`), not to a second lookup.
 */
export async function resolveWebhookTarget(url: string | null | undefined): Promise<WebhookTarget> {
  if (!url?.trim()) throw badRequest("notifications.webhookUrlEmpty");
  const parsed = URL.parse(url);
  if (!parsed?.hostname) throw badRequest("notifications.webhookUrlInvalid");
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw badRequest("notifications.webhookUrlScheme");
  const host = parsed.hostname.toLowerCase();
  if (host.startsWith("[") || host === "instance-data" || host.endsWith("metadata.google.internal"))
    throw badRequest("notifications.webhookUrlBlocked");
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true }).catch(() => {
        throw badRequest("notifications.webhookUrlUnresolved");
      });
  if (!addresses.length) throw badRequest("notifications.webhookUrlUnresolved");
  if (!addresses.every((a) => isPublicAddress(a.address)))
    throw badRequest("notifications.webhookUrlBlocked");
  const [first] = addresses;
  return { url: parsed, address: first!.address, family: first!.family === 6 ? 6 : 4 };
}

export async function assertWebhookUrl(url: string | null | undefined): Promise<void> {
  await resolveWebhookTarget(url);
}

/**
 * POSTs to the approved address and returns the status. The socket's lookup is pinned to that address,
 * so a DNS answer that changed after the check cannot move the connection; TLS still checks the
 * certificate against the host name, which also sets SNI and the Host header.
 */
export function postToTarget(target: WebhookTarget, headers: Record<string, string>, body: string, timeoutMs: number): Promise<number> {
  const { url, address, family } = target;
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  const { promise, resolve, reject } = Promise.withResolvers<number>();
  const req = send(
    {
      hostname: url.hostname,
      port: url.port,
      path: `${url.pathname}${url.search}`,
      method: "POST",
      headers: { ...headers, "content-length": Buffer.byteLength(body) },
      lookup: pinnedLookup(address, family),
    },
    (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    },
  );
  const timer = setTimeout(() => req.destroy(new Error("Webhook timed out")), timeoutMs);
  req.on("close", () => clearTimeout(timer));
  req.on("error", reject);
  req.end(body);
  return promise;
}

export interface Delivery {
  endpointId: number;
  event: WebhookEvent;
  deliveryId: string;
  body: string;
}

/** The property Java puts the serialized record under. */
const SERIALIZED_FIELD: Partial<Record<WebhookEvent, string>> = {
  ASSET_STATUS_CHANGE: "changedAsset",
  METER_TRIGGER_STATUS_CHANGE: "triggeredWorkOrder",
  NEW_ASSET: "newAsset",
  NEW_CATEGORY_ON_WORK_ORDER: "changedWorkOrder",
  NEW_COMMENT_ON_WORK_ORDER: "newComment",
  NEW_LOCATION: "newLocation",
  NEW_PART: "newPart",
  NEW_PURCHASE_ORDER: "newPurchaseOrder",
  NEW_VENDOR: "newVendor",
  NEW_WORK_ORDER: "newWorkOrder",
  NEW_REQUEST: "newRequest",
  PART_CHANGE: "changedPart",
  PART_DELETE: "deletePart",
  PART_QUANTITY_CHANGED: "changedPart",
  PURCHASE_ORDER_CHANGE: "changedPurchaseOrder",
  PURCHASE_ORDER_STATUS_CHANGE: "changedPurchaseOrder",
  WORK_ORDER_CHANGE: "changedWorkOrder",
  WORK_ORDER_DELETE: "deleteWorkOrder",
  WORK_ORDER_STATUS_CHANGE: "changedWorkOrder",
  WORK_REQUEST_STATUS_CHANGE: "changedRequest",
};

/** Events an endpoint may take only when something was approved, or only when it was not. */
const DECISIONS: WebhookEvent[] = ["WORK_REQUEST_STATUS_CHANGE", "PURCHASE_ORDER_STATUS_CHANGE"];

/** An endpoint without a filter takes everything; an event without a value passes every filter. */
const passes = (allowed: unknown[], values: unknown[]) =>
  !allowed.length || !values.length || values.some((v) => allowed.includes(v));

/**
 * Queues one delivery to every enabled endpoint of the company subscribed to `event`.
 * `payload` is the event's own fields; `extra.serialize` is the record as the REST API returns it.
 * Endpoint filters read `payload.newStatus`, `payload.newCategoryId` and `extra.changedFields`.
 * Never throws; false means the event was not queued.
 */
export async function emitWebhook(
  companyId: number,
  event: WebhookEvent,
  payload: Record<string, unknown>,
  extra?: { changedFields?: string[]; serialize?: unknown },
): Promise<boolean> {
  try {
    const endpoints = await db
      .select({ id: webhookEndpoint.id, serialize: webhookEndpoint.serialize, approved: webhookEndpoint.approved })
      .from(webhookEndpoint)
      .where(and(eq(webhookEndpoint.companyId, companyId), eq(webhookEndpoint.enabled, true), eq(webhookEndpoint.event, event)));
    if (!endpoints.length) return true;
    const filters = await endpointFilters(endpoints.map((e) => e.id));
    const changed = extra?.changedFields ?? [];
    const status = payload.newStatus == null ? [] : [payload.newStatus];
    const category = typeof payload.newCategoryId === "number" ? [payload.newCategoryId] : [];
    const field = SERIALIZED_FIELD[event];

    for (const endpoint of endpoints) {
      const f = filters(endpoint.id);
      const wanted =
        passes(event.startsWith("PART_") ? f.partFields : f.woFields, changed) &&
        (event !== "ASSET_STATUS_CHANGE" || passes(f.assetStatuses, status)) &&
        (event !== "WORK_ORDER_STATUS_CHANGE" || passes(f.workOrderStatuses, status)) &&
        (!DECISIONS.includes(event) || endpoint.approved === null || endpoint.approved === (payload.newStatus === "APPROVED")) &&
        (event !== "NEW_CATEGORY_ON_WORK_ORDER" || passes(f.categoryIds, category));
      if (!wanted) continue;
      const body = JSON.stringify({
        ...payload,
        occurredAt: new Date(),
        companyId,
        ...(field ? { [field]: endpoint.serialize ? (extra?.serialize ?? null) : null } : {}),
      });
      const delivery: Delivery = { endpointId: endpoint.id, event, deliveryId: crypto.randomUUID(), body };
      await enqueue("webhook-delivery", delivery, companyId);
    }
    return true;
  } catch (error) {
    logFailure(error, `[webhook] ${event} for company ${companyId} was not queued`);
    return false;
  }
}

/** The element collections of several endpoints, looked up by endpoint id. */
export async function endpointFilters(ids: number[]) {
  const [assets, statuses, woFields, partFields, categories] = await Promise.all([
    db.select().from(webhookEndpointAssetStatuses).where(inArray(webhookEndpointAssetStatuses.webhookEndpointId, ids)),
    db.select().from(webhookEndpointWorkOrderStatuses).where(inArray(webhookEndpointWorkOrderStatuses.webhookEndpointId, ids)),
    db.select().from(webhookEndpointWoFields).where(inArray(webhookEndpointWoFields.webhookEndpointId, ids)),
    db.select().from(webhookEndpointPartFields).where(inArray(webhookEndpointPartFields.webhookEndpointId, ids)),
    db.select().from(webhookEndpointWorkOrderCategories).where(inArray(webhookEndpointWorkOrderCategories.webhookEndpointId, ids)),
  ]);
  return (id: number) => ({
    assetStatuses: assets.filter((r) => r.webhookEndpointId === id).map((r) => r.assetStatuses),
    workOrderStatuses: statuses.filter((r) => r.webhookEndpointId === id).map((r) => r.workOrderStatuses),
    woFields: woFields.filter((r) => r.webhookEndpointId === id).map((r) => r.woFields),
    partFields: partFields.filter((r) => r.webhookEndpointId === id).map((r) => r.partFields),
    categoryIds: categories.filter((r) => r.webhookEndpointId === id).map((r) => r.workOrderCategoriesId),
  });
}
