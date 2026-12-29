import type { ApprovalStatus } from "../../../server/lib/enums";
import type { useAuth } from "../../app/auth";
import { PermissionEntity } from "../../app/permissions";
import type { CustomFieldValueShow } from "../../components/CustomFields";

export type PORow = {
  id: number;
  name: string;
  status: ApprovalStatus;
  category: { id: number; name: string } | null;
  vendor: { id: number; companyName: string } | null;
  shippingDueDate: string | null;
  shippingAdditionalDetail: string;
  shippingShipToName: string;
  shippingCompanyName: string;
  shippingAddress: string;
  shippingCity: string;
  shippingState: string;
  shippingZipCode: string;
  shippingPhone: string;
  shippingFax: string;
  additionalInfoDate: string | null;
  additionalInfoRequisitionedName: string;
  additionalInfoShippingOrderCategory: string;
  additionalInfoTerm: string;
  additionalInfoNotes: string;
  customFieldValues: CustomFieldValueShow[];
  partQuantities: PartLine[];
  /** Changes with the terms, custom values and lines; an answer names the one it is for. */
  revision: string;
  createdBy: number | null;
  createdAt: string;
};

export type PartLine = {
  id: number;
  quantity: number;
  part: { id: number; name: string; cost: number; unit: string; description: string };
};

/** The server lets an approver edit any order, and its creator until it is approved. */
export const canEditOrder = ({ canEdit, canEditOther }: Pick<ReturnType<typeof useAuth>, "canEdit" | "canEditOther">, order: PORow) =>
  canEditOther(PermissionEntity.PURCHASE_ORDERS) ||
  (order.status !== "APPROVED" && canEdit(PermissionEntity.PURCHASE_ORDERS, order));

/** Once it is approved, having created it is no longer enough to delete it. */
export const canDeleteOrder = ({ canDelete, canEditOther }: Pick<ReturnType<typeof useAuth>, "canDelete" | "canEditOther">, order: PORow) =>
  canDelete(PermissionEntity.PURCHASE_ORDERS, order) &&
  (order.status !== "APPROVED" || canEditOther(PermissionEntity.PURCHASE_ORDERS) || canDelete(PermissionEntity.PURCHASE_ORDERS, {}));
