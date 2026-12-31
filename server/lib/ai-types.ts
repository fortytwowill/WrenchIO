/** Types shared by the AI assistant's provider client, tools, agent loop and route. */

export type Priority = "NONE" | "LOW" | "MEDIUM" | "HIGH";

/** A model's request to run a tool. `extra_content` is sent back unchanged (Gemini needs its thought signature). */
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  extra_content?: unknown;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** A draft the person reviews and saves through the normal form. Nothing is saved by the assistant. */
export interface Draft {
  kind: "workOrder" | "request";
  title: string;
  description: string;
  priority: Priority;
  dueDate: string | null;
  asset: { id: number; name: string } | null;
  location: { id: number; name: string } | null;
}

export interface Card {
  kind: "workOrder" | "request" | "asset" | "part" | "location" | "preventiveMaintenance";
  id: number;
  ref: string | null;
  title: string;
  status: string | null;
  priority: Priority | null;
  date: string | null;
  context: string | null;
  stock: { quantity: number; min: number; unit: string } | null;
  /** Description text for the model; the page does not show it. */
  note: string | null;
}

/** What the client receives, one JSON object per line. */
export type ChatEvent =
  | { type: "delta"; text: string }
  | { type: "tool"; name: string }
  | { type: "results"; items: Card[]; total: number }
  | { type: "draft"; draft: Draft }
  | { type: "error"; message: string }
  | { type: "done" };
