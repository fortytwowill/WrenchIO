/** Every minute: the webhook for work orders that have just passed their due date. */
import { and, eq, exists, gt, lt, sql } from "drizzle-orm";
import { db, webhookEndpoint, workOrder } from "../db/index.ts";
import { ordinal, StatusStatus } from "../lib/enums.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import type { Job } from "./queue.ts";

/** Older due dates are not announced, so a new endpoint or a long outage does not flood receivers. */
const WINDOW = 86_400_000;

export async function emitOverdue(now = new Date()): Promise<void> {
  const subscribed = db
    .select({ id: webhookEndpoint.id })
    .from(webhookEndpoint)
    .where(
      and(
        eq(webhookEndpoint.companyId, workOrder.companyId),
        eq(webhookEndpoint.enabled, true),
        eq(webhookEndpoint.event, "WORK_ORDER_OVERDUE"),
        lt(webhookEndpoint.createdAt, workOrder.dueDate),
      ),
    );
  // Marked in the same statement, so two runs cannot both send it. A new due date is announced again.
  const due = await db
    .update(workOrder)
    .set({ overdueNotifiedFor: sql`${workOrder.dueDate}`, updatedAt: sql`${workOrder.updatedAt}` })
    .where(
      and(
        lt(workOrder.dueDate, now),
        gt(workOrder.dueDate, new Date(now.getTime() - WINDOW)),
        sql`${workOrder.overdueNotifiedFor} is distinct from ${workOrder.dueDate}`,
        sql`${workOrder.status} is distinct from ${ordinal(StatusStatus, "COMPLETE")}`,
        eq(workOrder.archived, false),
        exists(subscribed),
      ),
    )
    .returning({ id: workOrder.id, title: workOrder.title, dueDate: workOrder.dueDate, companyId: workOrder.companyId });
  // shortcut: a crash between the mark and the queue still loses the event; use an outbox if that matters.
  for (const row of due) {
    const payload = { workOrderId: row.id, workOrderTitle: row.title, dueDate: row.dueDate };
    if (await emitWebhook(row.companyId, "WORK_ORDER_OVERDUE", payload)) continue;
    // Not queued: unmarked, so the next run tries again.
    await db
      .update(workOrder)
      .set({ overdueNotifiedFor: null, updatedAt: sql`${workOrder.updatedAt}` })
      .where(eq(workOrder.id, row.id));
  }
}

export default { name: "work-order-overdue", cron: "* * * * *", handler: () => emitOverdue() } satisfies Job;
