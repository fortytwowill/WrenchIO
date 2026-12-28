/** Comments and history of work orders. */
import { Router } from "express";
import { and, count, eq, exists, inArray } from "drizzle-orm";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { comment, commentFiles, db, file, ownUser, workOrderHistory } from "../db/index.ts";
import { appLinks } from "../lib/app-links.ts";
import { updatedByActor, createdByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { sendMail } from "../lib/emails.ts";
import { auditFields, userMinis } from "../lib/dto.ts";
import { badRequest, forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { mentionedIds, withoutMentionIds } from "../lib/mentions.ts";
import { notify } from "../lib/notifications.ts";
import { assertAttachable, assertRefs } from "../lib/tenant.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { cleanText } from "../services/sanitize.ts";
import { canCommentWorkOrder, findWorkOrder, viewableWorkOrder, workOrderUserIds, type WorkOrderRow } from "../services/work-order-access.ts";
import { workOrderHistoryEntries } from "../services/work-order-audit.ts";
import { commentShows } from "../services/work-order-extras.ts";
import { type Link, setLinks } from "../services/links.ts";
import { mailRecipients } from "../services/audience.ts";
import { zRefs, zRequiredRef } from "../lib/inputs.ts";

export const router = Router();

const filesOfComment: Link = { table: commentFiles, owner: "commentId", ref: "filesId" };

type CommentRow = typeof comment.$inferSelect;

router.post("/comments/search/:workOrderId", requireClient, async (req, res) => {
  const wo = await viewableWorkOrder(intParam(req, "workOrderId"));
  const rows = await db
    .select()
    .from(comment)
    .where(and(eq(comment.workOrderId, wo.id), eq(comment.companyId, actor().companyId)));
  const history = (await workOrderHistoryEntries(wo.id, actor().locale)).map((entry) => ({
    // Below zero, so it never equals a comment's id.
    id: -entry.revision,
    createdBy: null,
    updatedBy: null,
    createdAt: entry.createdAt,
    updatedAt: null,
    sourceOperationId: null,
    user: entry.user,
    authorDeleted: false,
    content: entry.name,
    files: [],
    system: true,
  }));
  const all = [...(await commentShows(rows)), ...history];
  res.json(all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()));
});

router.get("/comments/count/:workOrderId", requireClient, async (req, res) => {
  const wo = await viewableWorkOrder(intParam(req, "workOrderId"));
  const [all] = await db.select({ n: count() }).from(comment).where(eq(comment.workOrderId, wo.id));
  const [withFiles] = await db
    .select({ n: count() })
    .from(comment)
    .where(
      and(
        eq(comment.workOrderId, wo.id),
        exists(db.select().from(commentFiles).where(eq(commentFiles.commentId, comment.id))),
      ),
    );
  res.json({ count: all!.n, withFilesCount: withFiles!.n });
});

/** Tells the people on the work order, its creator and everyone mentioned, except the author. */
async function announce(row: CommentRow, wo: WorkOrderRow, updated: boolean): Promise<void> {
  const me = actor();
  const candidates = new Set([...(await workOrderUserIds(wo)), ...mentionedIds(row.content)]);
  if (wo.createdBy) candidates.add(wo.createdBy);
  candidates.delete(me.id);
  if (!candidates.size) return;
  const users = await db
    .select({ id: ownUser.id })
    .from(ownUser)
    .where(and(inArray(ownUser.id, [...candidates]), eq(ownUser.companyId, me.companyId)));
  const userIds = users.map((u) => u.id);
  const author = `${me.firstName} ${me.lastName}`;
  await notify({
    userIds,
    type: "WORK_ORDER",
    resourceId: wo.id,
    messageKey: updated ? "commentUpdated" : "newComment",
    params: { user: author, title: wo.title },
  });
  await sendMail({
    to: await mailRecipients(userIds, "workOrders"),
    subjectKey: updated ? "email.commentUpdatedSubject" : "email.newCommentSubject",
    template: updated ? "comment-updated" : "new-comment",
    params: {
      userFullName: author,
      workOrderTitle: wo.title,
      commentContent: row.content,
      commentLink: appLinks.comment(wo.id, row.id!),
    },
    locale: me.locale,
  });
}

const content = z.string().transform((value) => {
  const cleaned = cleanText(value);
  if (!cleaned.trim()) throw badRequest("errors.invalidField", { field: "content" });
  return cleaned;
});
const files = zRefs;

router.post("/comments", requireClient, async (req, res) => {
  const input = body(req, z.object({ workOrder: zRequiredRef, content, files }));
  const wo = await viewableWorkOrder(input.workOrder);
  if (!(await canCommentWorkOrder(wo))) throw forbidden();
  await assertRefs(file, "files", input.files);
  await assertAttachable(input.files);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(comment)
      .values({
        companyId: wo.companyId,
        workOrderId: wo.id,
        userId: actor().id,
        content: input.content,
        ...createdByActor(),
      })
      .returning();
    await setLinks(filesOfComment, created!.id!, input.files, tx);
    return created!;
  });
  await announce(row, wo, false);
  const [shown] = await commentShows([row]);
  await emitWebhook(
    wo.companyId,
    "NEW_COMMENT_ON_WORK_ORDER",
    {
      commentId: row.id,
      workOrderId: wo.id,
      workOrderTitle: wo.title,
      commentContent: withoutMentionIds(row.content),
      createdBy: `${actor().firstName} ${actor().lastName}`,
    },
    { serialize: shown },
  );
  res.json(shown);
});

async function ownComment(id: number): Promise<CommentRow> {
  const [row] = await db.select().from(comment).where(eq(comment.id, id));
  if (!row) throw notFound();
  if (row.companyId !== actor().companyId) throw forbidden();
  return row;
}

router.get("/comments/:id", requireClient, async (req, res) => {
  const row = await ownComment(intParam(req));
  await viewableWorkOrder(row.workOrderId);
  const [shown] = await commentShows([row]);
  res.json(shown);
});

router.patch("/comments/:id", requireClient, async (req, res) => {
  const found = await ownComment(intParam(req));
  if (found.userId !== actor().id) throw forbidden();
  const input = patchBody(req, z.object({ content, files }));
  // Checked before the change, so a refusal never follows a saved edit.
  const wo = await viewableWorkOrder(found.workOrderId);
  if (!(await canCommentWorkOrder(wo))) throw forbidden();
  await assertRefs(file, "files", input.files ?? []);
  const attached = await db.select({ id: commentFiles.filesId }).from(commentFiles).where(eq(commentFiles.commentId, found.id!));
  await assertAttachable(input.files ?? [], attached.map((f) => f.id));
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(comment)
      .set({ content: input.content, ...updatedByActor() })
      .where(eq(comment.id, found.id!))
      .returning();
    await setLinks(filesOfComment, found.id!, input.files, tx);
    return updated!;
  });
  await announce(row, wo, true);
  const [shown] = await commentShows([row]);
  res.json(shown);
});

router.delete("/comments/:id", requireClient, async (req, res) => {
  const found = await ownComment(intParam(req));
  if (found.userId !== actor().id) throw forbidden();
  if (!(await canCommentWorkOrder(await findWorkOrder(found.workOrderId)))) throw forbidden();
  await db.delete(comment).where(eq(comment.id, found.id!));
  res.json(ok("Deleted successfully"));
});

router.get("/work-order-histories/work-order/:id", async (req, res) => {
  const wo = await viewableWorkOrder(intParam(req));
  res.json(await workOrderHistoryEntries(wo.id, actor().locale));
});

router.get("/work-order-histories/:id", async (req, res) => {
  const [row] = await db.select().from(workOrderHistory).where(eq(workOrderHistory.id, intParam(req)));
  if (!row) throw notFound();
  await viewableWorkOrder(row.workOrderId);
  const users = await userMinis([row.userId]);
  res.json({ ...auditFields(row), name: row.name, user: (row.userId && users.get(row.userId)) || null });
});

