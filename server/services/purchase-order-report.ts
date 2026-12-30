/** The purchase order PDF: the order as it asks for, its lines at the parts' current costs, and signature lines. */
import { eq } from "drizzle-orm";
import type { Content } from "pdfmake/interfaces";
import { ApprovalStatus, enumName } from "../lib/enums.ts";
import { currency, db, part, partQuantity, purchaseOrder, purchaseOrderCategory, vendor } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { byIds } from "../lib/dto.ts";
import { facts, renderPdf, table } from "../lib/pdf.ts";
import { findOwned } from "../lib/tenant.ts";
import { canView, must } from "./inventory.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";

/** Calendar days are stored at UTC midnight, so they print in UTC: a local zone would show the day before. */
function dayFormatter(dayFirst: boolean) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "2-digit" });
  return (date: Date | null): string => {
    if (!date) return "";
    const fields = Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
    return dayFirst ? `${fields.day}/${fields.month}/${fields.year}` : `${fields.month}/${fields.day}/${fields.year}`;
  };
}

export async function purchaseOrderPdf(id: number): Promise<Buffer> {
  const order = await findOwned(purchaseOrder, id);
  must(canView("PURCHASE_ORDERS", order.createdBy));
  const { locale, company: owner, preferences } = actor();
  const L = (key: string) => t(locale, `inventory.poReport_${key}`);
  const day = dayFormatter(preferences.dateFormat !== 0);
  const money = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const [lines, custom, vendors, categories, currencies] = await Promise.all([
    db
      .select({ quantity: partQuantity.quantity, name: part.name, cost: part.cost })
      .from(partQuantity)
      .innerJoin(part, eq(part.id, partQuantity.partId))
      .where(eq(partQuantity.purchaseOrderId, order.id))
      .orderBy(partQuantity.id),
    customFieldValuesByOwner("purchaseOrderId", [order.id]),
    byIds(vendor, [order.vendorId]),
    byIds(purchaseOrderCategory, [order.categoryId]),
    byIds(currency, [preferences.currencyId]),
  ]);
  const code = currencies.get(preferences.currencyId ?? 0)?.code ?? "";
  const status = enumName(ApprovalStatus, order.status) ?? "PENDING";
  const total = lines.reduce((sum, l) => sum + l.quantity * l.cost, 0);

  const content: Content[] = [
    {
      columns: [
        { stack: [{ text: owner.name ?? "", bold: true, fontSize: 14 }, { text: owner.phone ?? "" }] },
        { stack: [{ text: L("title"), bold: true, fontSize: 18 }, { text: `${L("number")} ${order.id}` }], alignment: "right" },
      ],
    },
    { text: order.name, bold: true, fontSize: 14, margin: [0, 16, 0, 4] },
    { text: L(`status_${status}`), margin: [0, 0, 0, 8] },
    ...facts([
      [L("vendor"), vendors.get(order.vendorId ?? 0)?.companyName ?? L("notSpecified")],
      [L("category"), categories.get(order.categoryId ?? 0)?.name],
      [L("dueDate"), day(order.shippingDueDate)],
    ]),
    { text: L("shipHeading"), bold: true, margin: [0, 12, 0, 4] },
    ...facts([
      [L("shipName"), order.shippingShipToName],
      [L("shipCompany"), order.shippingCompanyName],
      [L("address"), order.shippingAddress],
      [L("city"), order.shippingCity],
      [L("state"), order.shippingState],
      [L("postalCode"), order.shippingZipCode],
      [L("phone"), order.shippingPhone],
      [L("fax"), order.shippingFax],
      [L("shippingDetail"), order.shippingAdditionalDetail],
    ]),
    { text: L("lines"), bold: true, margin: [0, 12, 0, 4] },
    table(
      [L("part"), L("quantity"), L("unitCost"), L("lineTotal")],
      lines.map((l) => [l.name, String(l.quantity), money.format(l.cost), money.format(l.quantity * l.cost)]),
    ),
    { text: [{ text: `${L("total")}: `, bold: true }, `${money.format(total)} ${code}`], margin: [0, 8, 0, 2] },
    { text: L("costsToday"), italics: true, margin: [0, 0, 0, 8] },
    { text: L("additional"), bold: true, margin: [0, 12, 0, 4] },
    ...facts([
      [L("date"), day(order.additionalInfoDate)],
      [L("requisitioner"), order.additionalInfoRequisitionedName],
      [L("shippingMethod"), order.additionalInfoShippingOrderCategory],
      [L("terms"), order.additionalInfoTerm],
      [L("notes"), order.additionalInfoNotes],
    ]),
    ...(custom.get(order.id) ?? []).flatMap((v) => facts([[String(v.customField.label), v.value]])),
    { columns: [`${L("requestedBy")}: ______________________`, `${L("signedOn")}: ____________`], margin: [0, 36, 0, 0] },
    { columns: [`${L("approvedBy")}: ______________________`, `${L("signedOn")}: ____________`], margin: [0, 24, 0, 0] },
  ];
  return renderPdf({ pageSize: "LETTER", pageMargins: [40, 40, 40, 40], defaultStyle: { fontSize: 10 }, content });
}
