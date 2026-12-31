/** Streaming client for the company's OpenAI-compatible chat endpoint (Chat Completions with tool calls). */
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { config } from "../config.ts";
import { HttpError } from "./errors.ts";
import type { ChatMessage, ToolCall } from "./ai-types.ts";
import { isPublicAddress, pinnedLookup } from "./webhooks.ts";

export interface AiConnection {
  endpoint: string;
  model: string;
  apiKey: string;
}

const MAX_STREAM_BYTES = 10_000_000;
const MAX_LINE_BYTES = 1_000_000;

/** Why an endpoint may not be used, or null. Shared by the settings save and every connection. */
export function endpointProblem(value: string): "ai.endpointInvalid" | "ai.endpointNotPublic" | null {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) return "ai.endpointInvalid";
  if (config.AI_ALLOW_PRIVATE_ENDPOINTS) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || host === "localhost" || host.endsWith(".localhost")) return "ai.endpointNotPublic";
  if (isIP(host) && !isPublicAddress(host)) return "ai.endpointNotPublic";
  return null;
}

function chatUrl(endpoint: string): URL {
  const url = new URL(endpoint);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/chat/completions`;
  return url;
}

/** Resolves the host once and pins the connection to the first address, so a later DNS answer cannot move it. */
async function pinnedTarget(url: URL) {
  let addresses: { address: string; family: number }[];
  try {
    addresses = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true });
  } catch {
    throw new HttpError(502, "ai.unreachable");
  }
  if (!addresses.length) throw new HttpError(502, "ai.unreachable");
  if (!config.AI_ALLOW_PRIVATE_ENDPOINTS && !addresses.every((a) => isPublicAddress(a.address))) {
    throw new HttpError(502, "ai.endpointNotPublic");
  }
  const first = addresses[0]!;
  return pinnedLookup(first.address, first.family === 6 ? 6 : 4);
}

function statusError(status: number): HttpError {
  if (status === 401 || status === 403) return new HttpError(502, "ai.keyRejected");
  if (status === 404) return new HttpError(502, "ai.modelNotFound");
  if (status === 429) return new HttpError(429, "ai.providerBusy");
  if (status === 400) return new HttpError(502, "ai.requestRejected");
  return new HttpError(502, "ai.providerError", { status });
}

/** Complete lines of a text stream, each capped; the total is capped too. */
async function* lines(stream: AsyncIterable<unknown>): AsyncGenerator<string> {
  let total = 0;
  let pending = "";
  for await (const chunk of stream) {
    const text = String(chunk);
    total += Buffer.byteLength(text);
    if (total > MAX_STREAM_BYTES) throw new HttpError(502, "ai.badReply");
    pending += text;
    for (let end = pending.indexOf("\n"); end !== -1; end = pending.indexOf("\n")) {
      yield pending.slice(0, end);
      pending = pending.slice(end + 1);
    }
    if (pending.length > MAX_LINE_BYTES) throw new HttpError(502, "ai.badReply");
  }
  if (pending) yield pending;
}

type ToolPart = {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: unknown };
  extra_content?: unknown;
};

/** Merges one streamed fragment of a tool call into the calls seen so far. */
function accumulate(calls: (ToolCall | undefined)[], part: ToolPart) {
  const last = calls.at(-1);
  const at = part.index ?? (part.id && part.id !== last?.id ? calls.length : Math.max(calls.length - 1, 0));
  const call = (calls[at] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
  if (part.id) call.id = part.id;
  call.function.name ||= part.function?.name ?? "";
  const args = part.function?.arguments;
  if (typeof args === "string") call.function.arguments += args;
  else if (args !== undefined && args !== null) call.function.arguments += JSON.stringify(args);
  if (part.extra_content !== undefined) call.extra_content = part.extra_content;
}

type Delta = { content?: unknown; tool_calls?: ToolPart[] };

/**
 * One model step. Yields text as it arrives and returns the full text with the tool calls it asked for.
 * Throws HttpError with a message key for every provider or network failure.
 */
export async function* streamChat(
  ai: AiConnection,
  request: { messages: ChatMessage[]; tools: unknown[]; tool_choice?: "none" },
  signal: AbortSignal,
): AsyncGenerator<{ type: "delta"; text: string }, { text: string; calls: ToolCall[] }, void> {
  const problem = endpointProblem(ai.endpoint);
  if (problem) throw new HttpError(400, problem);
  const url = chatUrl(ai.endpoint);
  const lookupFn = await pinnedTarget(url);
  const body = JSON.stringify({
    model: ai.model,
    messages: request.messages,
    stream: true,
    tools: request.tools,
    ...(request.tool_choice ? { tool_choice: request.tool_choice } : {}),
  });
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  const { promise, resolve, reject } = Promise.withResolvers<IncomingMessage>();
  const req = send(
    url,
    {
      method: "POST",
      agent: false,
      signal,
      lookup: lookupFn,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ai.apiKey}`,
        Accept: "text/event-stream",
        "Accept-Encoding": "identity",
        "Content-Length": Buffer.byteLength(body),
      },
    },
    resolve,
  );
  req.on("error", reject);
  req.end(body);
  const res = await promise.catch((error: unknown) => {
    if (signal.aborted) throw error;
    throw new HttpError(502, "ai.unreachable");
  });

  const status = res.statusCode ?? 0;
  if (status < 200 || status >= 300) {
    res.resume();
    throw statusError(status);
  }
  res.setEncoding("utf8");

  let text = "";
  const calls: (ToolCall | undefined)[] = [];
  let sawDelta = false;
  try {
    for await (const line of lines(res)) {
      const data = line.replace(/\r$/, "");
      if (!data.startsWith("data:")) continue;
      const payload = data.slice(5).trim();
      if (payload === "[DONE]") break;
      let json: { error?: unknown; choices?: { delta?: Delta }[] };
      try {
        json = JSON.parse(payload);
      } catch {
        throw new HttpError(502, "ai.badReply");
      }
      if (json.error) throw new HttpError(502, "ai.providerError", { status });
      const delta = json.choices?.[0]?.delta;
      if (!delta || typeof delta !== "object") continue;
      sawDelta = true;
      if (typeof delta.content === "string" && delta.content) {
        text += delta.content;
        yield { type: "delta", text: delta.content };
      }
      for (const part of delta.tool_calls ?? []) accumulate(calls, part);
    }
  } catch (error) {
    if (signal.aborted || error instanceof HttpError) throw error;
    throw new HttpError(502, "ai.unreachable");
  } finally {
    res.destroy();
  }
  if (!sawDelta) throw new HttpError(502, "ai.badReply");
  return {
    text,
    calls: calls.flatMap((call) => (call ? [{ ...call, id: call.id || `call_${randomUUID()}` }] : [])),
  };
}
