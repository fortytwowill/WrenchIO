import { useNavigate } from "react-router";
import { useSearch, useWrite } from "../../api/hooks";
import { api } from "../../api/client";
import { notifyError } from "../../lib/notify";

export type Notification = {
  id: number;
  message: string;
  seen: boolean;
  notificationType: string;
  resourceId: number | null;
  createdAt: string;
};

const PAGES: Record<string, string> = {
  WORK_ORDER: "/work-orders",
  REQUEST: "/requests",
  ASSET: "/assets",
  PART: "/parts",
  METER: "/meters",
  LOCATION: "/locations",
  PURCHASE_ORDER: "/purchase-orders",
};

export function notificationPath(n: Notification): string | null {
  if (n.notificationType === "TEAM") return "/people?tab=teams";
  const base = PAGES[n.notificationType];
  return base && n.resourceId ? `${base}/${n.resourceId}` : null;
}

export function useNotifications(pageNum: number, pageSize: number, unreadOnly = false) {
  return useSearch<Notification>("notifications", {
    filterFields: unreadOnly ? [{ field: "seen", operation: "eq", value: false }] : [],
    pageNum,
    pageSize,
    sortField: "createdAt",
    direction: "DESC",
  });
}

/** Marks as read, then opens the record it is about. */
export function useOpenNotification() {
  const navigate = useNavigate();
  const read = useWrite((id: number) => api.patch(`notifications/${id}`, { seen: true }), "notifications");
  return (n: Notification) => {
    if (!n.seen) read.mutate(n.id);
    const path = notificationPath(n);
    if (path) void navigate(path);
  };
}

export function useReadAll() {
  const { mutate, isPending } = useWrite(() => api.post("notifications/read-all"), "notifications");
  return { isPending, readAll: () => mutate(undefined, { onError: notifyError }) };
}
