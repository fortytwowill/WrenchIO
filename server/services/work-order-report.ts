/** The work order PDF report, with the same sections as Java's `work-order-report.html`. */
import { baseLinks } from "./planning-base.ts";
import { randomUUID } from "node:crypto";
import { asc, eq, inArray, or } from "drizzle-orm";
import pdfmake from "pdfmake";
import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import {
  additionalCost,
  asset,
  comment,
  commentFiles,
  currency,
  customer,
  db,
  file,
  location,
  ownUser,
  relation,
  task,
  taskBase,
  team,
  workOrderCategory,
  workOrderCustomers,
} from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { addressesIn, sendMail } from "../lib/emails.ts";
import { byIds } from "../lib/dto.ts";
import { enumName, Priority, RelationTypeInternal, StatusStatus } from "../lib/enums.ts";
import { badRequest } from "../lib/errors.ts";
import { orTooManyRequests, tryReport } from "../lib/rate-limit.ts";
import { objectKey, putObject, readObject, signedUrl } from "../lib/storage.ts";
import { withoutMentionIds } from "../lib/mentions.ts";
import { type EmbedImage, pdfImages } from "../lib/pdf-images.ts";
import { logFailure } from "../lib/sentry.ts";
import { assertPickable, assertRefs } from "../lib/tenant.ts";
import { linked } from "./links.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";
import { laborCost, laborsOfWorkOrder, rateVisibility } from "./labors.ts";
import { workOrderPartQuantities } from "./parts.ts";
import { cleanText } from "./sanitize.ts";
import { editableWorkOrder, viewableWorkOrder, type WorkOrderRow } from "./work-order-access.ts";
import { workOrderHistoryEntries } from "./work-order-audit.ts";
import { openLinks } from "./work-order-extras.ts";
import { orderedWorkOrders, workOrderFileRows } from "./work-order-dto.ts";

const fonts = `${new URL(".", import.meta.resolve("pdfmake/package.json")).pathname}fonts/Roboto`;
pdfmake.setFonts({
  Roboto: {
    normal: `${fonts}/Roboto-Regular.ttf`,
    bold: `${fonts}/Roboto-Medium.ttf`,
    italics: `${fonts}/Roboto-Italic.ttf`,
    bolditalics: `${fonts}/Roboto-MediumItalic.ttf`,
  },
});
// Images arrive as data URLs; the renderer may read nothing but its own fonts.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((path: string) => path.startsWith(fonts));

export interface ReportConfig {
  cost: boolean;
  comments: boolean;
  tasks: boolean;
  workOrderHistory: boolean;
  estimatedTime: boolean;
  locationAddress: boolean;
  priority: boolean;
  workOrderInformation: boolean;
  relations: boolean;
  files: boolean;
  signature: boolean;
}

async function images(embed: EmbedImage, rows: (typeof file.$inferSelect | undefined)[]): Promise<Content[]> {
  const out: Content[] = [];
  for (const row of rows) {
    if (!row || !/\.(png|jpe?g)$/i.test(row.name)) continue;
    // A file that has vanished from storage must not block the whole report.
    const url = await readObject(row.path).then(embed, (error: unknown) => void logFailure(error, `report: file ${row.id} left out`));
    if (url) out.push({ image: url, fit: [480, 280], margin: [0, 4, 0, 4] });
  }
  return out;
}

/** `forCustomers` lists every labour cost; a download leaves out those whose rate the actor may not see. */
export async function reportDefinition(wo: WorkOrderRow, config: ReportConfig, forCustomers = false): Promise<TDocumentDefinitions> {
  const me = actor();
  const { locale, company: owner, preferences } = me;
  const embed = pdfImages();
  const label = (key: string) => t(locale, `workOrders.${key}`);
  const color = /^#(?:[0-9a-f]{3}){1,2}$/i.test(preferences.color ?? "") ? preferences.color! : "#1f4e79";
  const dayFirst = preferences.dateFormat !== 0;
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: preferences.timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
  const day = (date: Date | null): string => {
    if (!date) return "";
    const part = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
    return dayFirst ? `${part.day}/${part.month}/${part.year}` : `${part.month}/${part.day}/${part.year}`;
  };

  const [assigned, chosen, fields, files, currencies] = await Promise.all([
    linked(baseLinks.workOrder.assignedTo, [wo.id]),
    linked(baseLinks.workOrder.customers, [wo.id]),
    customFieldValuesByOwner("workOrderId", [wo.id]),
    workOrderFileRows(wo.id),
    preferences.currencyId ? byIds(currency, [preferences.currencyId]) : new Map<number, { code: string }>(),
  ]);
  const assigneeIds = assigned.get(wo.id) ?? [];
  const [users, customers, locations, assets, teams, categories, pictures] = await Promise.all([
    byIds(ownUser, [wo.primaryUserId, wo.completedById, ...assigneeIds]),
    byIds(customer, chosen.get(wo.id) ?? []),
    byIds(location, [wo.locationId]),
    byIds(asset, [wo.assetId]),
    byIds(team, [wo.teamId]),
    byIds(workOrderCategory, [wo.categoryId]),
    byIds(file, [wo.imageId, owner.logoId]),
  ]);
  const code = [...currencies.values()][0]?.code ?? "";
  const fullName = (id: number | null) => {
    const user = id ? users.get(id) : undefined;
    return user ? `${user.firstName} ${user.lastName}` : "";
  };
  const status = enumName(StatusStatus, wo.status) ?? "OPEN";

  const content: Content[] = [];
  const section = (title: string, ...body: Content[]) => {
    content.push({ text: title, style: "section" }, ...body);
  };
  const table = (header: string[], rows: TableCell[][]): Content => ({
    table: {
      headerRows: 1,
      widths: header.map((_, i) => (i === 0 ? "*" : "auto")),
      body: [header.map((text) => ({ text, bold: true })), ...rows],
    },
    layout: "lightHorizontalLines",
  });
  const facts = (pairs: [string, string | number | null | undefined][]): Content[] =>
    pairs
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([name, value]) => ({ text: [{ text: `${name}: `, bold: true }, String(value)], margin: [0, 0, 0, 4] }));

  content.push({
    columns: [
      {
        stack: [
          ...(await images(embed, [pictures.get(owner.logoId ?? 0)])).map((logo) => ({ ...(logo as object), fit: [120, 60] }) as Content),
          { text: owner.name ?? "", bold: true, fontSize: 14 },
          { text: owner.phone ?? "" },
        ],
      },
      {
        stack: [
          { text: label("report_workOrder"), fontSize: 18, bold: true },
          { text: wo.customId ?? "", color, fontSize: 14 },
        ],
        alignment: "right",
      },
    ],
  });

  if (config.workOrderInformation)
    content.push({
      margin: [0, 12, 0, 0],
      stack: facts([
        [label("report_createdAt"), day(wo.createdAt)],
        [label("report_lastUpdated"), day(wo.updatedAt)],
        [label("report_assignedTo"), fullName(wo.primaryUserId)],
        [label("report_dueDate"), day(wo.dueDate)],
        [label("report_status"), label(`status_${status}`)],
        [label("report_priority"), config.priority ? label(`priority_${enumName(Priority, wo.priority) ?? "NONE"}`) : null],
      ]),
    });

  section(
    label("report_workOrder"),
    { text: wo.title, bold: true },
    ...(config.workOrderInformation && wo.description ? [{ text: wo.description }] : []),
    ...(await images(embed, [pictures.get(wo.imageId ?? 0)])),
  );

  if (config.workOrderInformation || config.locationAddress || config.estimatedTime) {
    const info = config.workOrderInformation;
    const assetRow = wo.assetId ? assets.get(wo.assetId) : undefined;
    section(
      label("report_details"),
      ...facts([
        [label("report_location"), config.locationAddress && wo.locationId ? locations.get(wo.locationId)?.name : null],
        [
          label("report_asset"),
          info && assetRow ? `${assetRow.name}${assetRow.serialNumber ? ` (${assetRow.serialNumber})` : ""}` : null,
        ],
        [label("report_estimatedStartDate"), config.estimatedTime ? day(wo.estimatedStartDate) : null],
        [label("report_estimatedDuration"), config.estimatedTime ? wo.estimatedDuration : null],
        [label("report_team"), info && wo.teamId ? teams.get(wo.teamId)?.name : null],
        [label("report_category"), info && wo.categoryId ? categories.get(wo.categoryId)?.name : null],
        [label("report_assignedTo"), info ? assigneeIds.map(fullName).join(",") : null],
        [label("report_customers"), info ? [...customers.values()].map((c) => c.name).join(",") : null],
        [label("report_completedBy"), info ? fullName(wo.completedById) : null],
        [label("report_completedOn"), info ? day(wo.completedOn) : null],
        [label("report_feedback"), info ? wo.feedback : null],
        ...(info
          ? (fields.get(wo.id) ?? []).map((f): [string, string | null] => [String(f.customField.label), f.value])
          : []),
      ]),
    );
  }

  if (config.tasks) await taskSection(wo.id, section, label, embed);

  if (config.cost) {
    const [labors, parts, costs] = await Promise.all([
      laborsOfWorkOrder(wo.id),
      workOrderPartQuantities([wo.id]),
      db.select().from(additionalCost).where(eq(additionalCost.workOrderId, wo.id)).orderBy(asc(additionalCost.id)),
    ]);
    if (labors.length) {
      const workers = await byIds(ownUser, labors.map((l) => l.assignedToId));
      const rateShown = await rateVisibility(labors);
      section(
        label("report_labors"),
        table(
          [label("report_user"), label("report_duration"), label("report_cost")],
          labors.map((l) => {
            const worker = l.assignedToId ? workers.get(l.assignedToId) : undefined;
            const days = Math.floor(l.duration / 86_400);
            return [
              worker ? `${worker.firstName} ${worker.lastName}` : "",
              t(locale, "workOrders.report_formatDate", {
                days,
                hours: Math.floor(l.duration / 3600) % 24,
                minutes: Math.floor(l.duration / 60) % 60,
              }),
              forCustomers || rateShown(l) ? `${laborCost(l)} ${code}` : "",
            ];
          }),
        ),
      );
    }
    if (parts.length)
      section(
        label("report_parts"),
        table(
          [label("report_parts"), label("report_quantity"), label("report_cost")],
          parts.map((p) => [p.part?.name ?? "", String(p.quantity), `${(p.part?.cost ?? 0) * p.quantity} ${code}`]),
        ),
      );
    if (costs.length)
      section(
        label("report_additionalCosts"),
        table(
          [label("report_description"), label("report_cost")],
          costs.map((c) => [c.description ?? "", `${c.cost} ${code}`]),
        ),
      );
  }

  if (config.relations) {
    const relations = await openLinks(
      await db
        .select()
        .from(relation)
        .where(or(eq(relation.parentId, wo.id), eq(relation.childId, wo.id)))
        .orderBy(asc(relation.id)),
    );
    if (relations.length) {
      const titles = new Map(
        (await orderedWorkOrders(relations.flatMap((r) => [r.parentId, r.childId]))).map((w) => [w.id, w.title]),
      );
      section(
        label("report_relations"),
        ...relations.map((r) => ({
          text: `${titles.get(r.parentId)} ${label(`relation_${enumName(RelationTypeInternal, r.relationType)}`)} ${titles.get(r.childId)}`,
        })),
      );
    }
  }

  if (config.workOrderHistory) {
    const history = await workOrderHistoryEntries(wo.id, locale);
    if (history.length)
      section(
        label("report_history"),
        ...history.map((h) => ({
          margin: [0, 0, 0, 6] as [number, number, number, number],
          stack: [
            { text: h.user ? `${h.user.firstName} ${h.user.lastName}` : "", bold: true },
            { text: h.name },
            { text: day(h.createdAt), color: "#667085" },
          ],
        })),
      );
  }

  if (config.comments) await commentSection(wo, section, label, day, embed);

  if (config.files) {
    const pictured = await images(embed, files);
    if (pictured.length) section(label("report_files"), ...pictured);
  }

  if (config.signature) {
    const drawn = /^data:image\/(?:png|jpe?g);base64,/.exec(wo.signature ?? "");
    const signed = drawn && (await embed(Buffer.from(wo.signature!.slice(drawn[0].length), "base64")));
    section(label("report_signature"), {
      columns: [
        signed ? { image: signed, fit: [200, 90] } : { text: "" },
        { text: [{ text: `${label("report_date")}: `, bold: true }, signed ? day(wo.completedOn) : ""] },
      ],
    });
  }

  content.push({ text: `${label("report_createdWith")} WrenchIO`, color: "#667085", margin: [0, 24, 0, 0] });

  return {
    content,
    info: { title: `${label("report_workOrder")} ${wo.customId ?? ""}` },
    defaultStyle: { fontSize: 10 },
    styles: { section: { fontSize: 12, bold: true, color, margin: [0, 14, 0, 6] } },
  };
}

type Section = (title: string, ...body: Content[]) => void;
type Label = (key: string) => string;

async function taskSection(workOrderId: number, section: Section, label: Label, embed: EmbedImage): Promise<void> {
  const tasks = await db
    .select({ task, label: taskBase.label })
    .from(task)
    .innerJoin(taskBase, eq(taskBase.id, task.taskBaseId))
    .where(eq(task.workOrderId, workOrderId))
    .orderBy(asc(task.createdAt), asc(task.id));
  if (!tasks.length) return;
  const attached = await db.select().from(file).where(inArray(file.taskId, tasks.map((r) => r.task.id)));
  const translated = ["OPEN", "ON_HOLD", "IN_PROGRESS", "COMPLETE", "PASS", "FLAG", "FAIL"];
  const body: Content[] = [];
  for (const { task: row, label: title } of tasks) {
    const value = row.value ?? "";
    body.push(
      { text: title, bold: true },
      { text: translated.includes(value) ? label(`status_${value}`) : value },
      { text: row.notes ?? "", margin: [0, 0, 0, 6] },
      ...(await images(embed, attached.filter((f) => f.taskId === row.id))),
    );
  }
  section(label("report_tasks"), ...body);
}

async function commentSection(
  wo: WorkOrderRow,
  section: Section,
  label: Label,
  day: (date: Date | null) => string,
  embed: EmbedImage,
): Promise<void> {
  const rows = await db.select().from(comment).where(eq(comment.workOrderId, wo.id)).orderBy(asc(comment.createdAt));
  if (!rows.length) return;
  const [authors, attached] = await Promise.all([
    byIds(ownUser, rows.map((r) => r.userId)),
    db
      .select({ commentId: commentFiles.commentId, file })
      .from(commentFiles)
      .innerJoin(file, eq(file.id, commentFiles.filesId))
      .where(inArray(commentFiles.commentId, rows.map((r) => r.id!))),
  ]);
  const body: Content[] = [];
  for (const row of rows) {
    const author = row.userId ? authors.get(row.userId) : undefined;
    body.push(
      { text: author ? `${author.firstName} ${author.lastName}` : row.userId === null ? label("report_deletedUser") : "", bold: true },
      { text: day(row.updatedAt ?? row.createdAt), color: "#667085" },
      { text: withoutMentionIds(row.content), margin: [0, 0, 0, 6] },
      ...(await images(embed, attached.filter((a) => a.commentId === row.id).map((a) => a.file))),
    );
  }
  section(label("report_comments"), ...body);
}

/** The report of a work order the actor may see. */
export async function workOrderPdf(id: number, config: ReportConfig): Promise<Buffer> {
  const wo = await viewableWorkOrder(id);
  return pdfmake.createPdf(await reportDefinition(wo, config)).getBuffer();
}

/** Stores the report and returns a download link. */
export async function storedReport(id: number, config: ReportConfig): Promise<string> {
  const pdf = await workOrderPdf(id, config);
  const key = objectKey(`${randomUUID()}.pdf`, `reports/${actor().companyId}`);
  await putObject(key, pdf, "application/pdf");
  return signedUrl(key);
}

export async function sendReport(
  id: number,
  customerIds: number[],
  config: ReportConfig,
  message: string | null,
): Promise<void> {
  const me = actor();
  const wo = await editableWorkOrder(id);
  await assertRefs(customer, "customers", customerIds);
  const onOrder = (await linked({ table: workOrderCustomers, owner: "workOrderId", ref: "customersId" }, [id])).get(id);
  await assertPickable(customer, customerIds, onOrder);
  // One customer's field may hold several: each counts, and each is compared with the sender's own.
  const typed = [...(await byIds(customer, customerIds)).values()].flatMap((c) => addressesIn(c.email ?? ""));
  const emails = [...new Map(typed.map((email) => [email.toLowerCase(), email])).values()];
  if (!emails.length) throw badRequest("workOrders.noCustomerEmail");
  await orTooManyRequests(tryReport(me.companyId, emails));
  const mail = async (to: string[], forCustomers: boolean) =>
    sendMail({
      to,
      subjectKey: "email.workOrderReportSubject",
      template: "work-order-report-email",
      params: {
        userName: `${me.firstName} ${me.lastName}`,
        customMessage: cleanText(message ?? ""),
        workOrderTitle: wo.title,
      },
      locale: me.locale,
      attachments: [
        {
          filename: `${t(me.locale, "workOrders.report_fileName")}.pdf`,
          content: await pdfmake.createPdf(await reportDefinition(wo, config, forCustomers)).getBuffer(),
          contentType: "application/pdf",
        },
      ],
    });
  // Customers see every cost; a sender who may not gets a copy of their own.
  const labors = config.cost ? await laborsOfWorkOrder(wo.id) : [];
  const seesAll = labors.every(await rateVisibility(labors));
  const others = emails.filter((email) => email.toLowerCase() !== me.email.toLowerCase());
  await mail(seesAll ? [...others, me.email] : others, true);
  if (!seesAll) await mail([me.email], false);
}
