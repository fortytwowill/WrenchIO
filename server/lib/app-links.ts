/** Addresses of the web app's pages, for mail and redirects. */
import { config } from "../config.ts";

const page = (path: string, query: Record<string, string | number> = {}): string => {
  const search = new URLSearchParams(Object.entries(query).map(([name, value]) => [name, String(value)])).toString();
  return `${config.APP_URL}${path}${search && `?${search}`}`;
};

export const appLinks = {
  workOrders: () => page("/work-orders"),
  workOrder: (id: number) => page(`/work-orders/${id}`),
  comment: (workOrderId: number, commentId: number) => page(`/work-orders/${workOrderId}`, { commentId }),
  request: (id: number) => page(`/requests/${id}`),
  part: (id: number) => page(`/parts/${id}`),
  purchaseOrder: (id: number) => page(`/purchase-orders/${id}`),
  preventiveMaintenance: (id: number) => page(`/preventive-maintenances/${id}`),
  people: () => page("/people"),
  signIn: (email: string) => page("/sign-in", { email }),
  signUp: (invitation: { email: string; role: number; token: string }) => page("/sign-up", invitation),
  recoverPassword: (email?: string) => page("/recover-password", email ? { email } : {}),
  resetPassword: () => page("/reset-password"),
  confirmAccount: (action: string, token: string) => page("/confirm-account", { action, token }),
};
