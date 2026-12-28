import type { WebhookEvent } from "../../../server/lib/enums";

export type Webhook = {
  id: number;
  url: string;
  event: WebhookEvent;
  /** Masked, except in the reply that creates the webhook. */
  secret: string;
  assetStatuses: string[];
  workOrderStatuses: string[];
  workOrderCategories: { id: number; name: string }[];
  woFields: string[];
  partFields: string[];
  approved: boolean | null;
  serialize: boolean;
  lastTriggeredAt: string | null;
};
