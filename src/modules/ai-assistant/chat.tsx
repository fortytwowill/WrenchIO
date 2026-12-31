/** The assistant conversation, kept in memory so it survives page changes and is lost on reload. */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { failureText, send } from "../../api/client";
import { useAuth } from "../../app/auth";
import type { Card, ChatEvent, Draft } from "../../../server/lib/ai-types";

export type Created = { id: number; ref: string };
export type DraftEntry = Draft & { created?: Created };

export type Turn =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      id: number;
      text: string;
      cards: Card[];
      total: number;
      drafts: DraftEntry[];
      /** The tool the assistant is running now, shown as "looking" or "drafting". */
      tool?: string;
      status: "answering" | "done" | "stopped" | "failed";
      error?: string;
    };

interface AssistantChat {
  turns: Turn[];
  busy: boolean;
  /** Starts an answer; false when one is already running or the text is empty. */
  ask: (text: string) => boolean;
  stop: () => void;
  clear: () => void;
  setCreated: (turnId: number, draftIndex: number, created: Created) => void;
}

const Context = createContext<AssistantChat | null>(null);

/** One message as the chat endpoint takes it. */
export type HistoryMessage = { role: "user" | "assistant"; content: string; cards?: Pick<Card, "kind" | "id" | "ref" | "title">[]; draft?: string };

const MAX_CHARS = 4000;
const MAX_CARDS = 20;
const MAX_MESSAGES = 20;

export function AssistantChatProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation("ai-assistant");
  const { user } = useAuth();
  const [turns, setTurns] = useState<Turn[]>([]);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  const nextId = useRef(1);
  const controller = useRef<AbortController | null>(null);

  // Leaving the app stops the answer; moving between pages does not.
  useEffect(() => () => controller.current?.abort(), []);

  const busy = turns.some((turn) => turn.role === "assistant" && turn.status === "answering");

  /** Only completed question-and-answer pairs go back to the model, with what the app showed. */
  const history = (question: string) => {
    const messages: HistoryMessage[] = [];
    const past = turnsRef.current;
    for (let i = 0; i + 1 < past.length; i += 2) {
      const asked = past[i];
      const answer = past[i + 1];
      if (asked?.role !== "user" || answer?.role !== "assistant" || answer.status !== "done") continue;
      messages.push({ role: "user", content: asked.text.slice(0, MAX_CHARS) });
      messages.push({
        role: "assistant",
        content: answer.text.slice(0, MAX_CHARS),
        cards: answer.cards.slice(0, MAX_CARDS).map(({ kind, id, ref, title }) => ({ kind, id, ref, title })),
        draft: answer.drafts.at(-1)?.title,
      });
    }
    messages.push({ role: "user", content: question.slice(0, MAX_CHARS) });
    return messages.slice(-MAX_MESSAGES);
  };

  const patch = (turnId: number, change: (turn: Extract<Turn, { role: "assistant" }>) => Partial<Extract<Turn, { role: "assistant" }>>) =>
    setTurns((current) => current.map((turn) => (turn.role === "assistant" && turn.id === turnId ? { ...turn, ...change(turn) } : turn)));

  const run = async (abort: AbortController, messages: HistoryMessage[], turnId: number) => {
    let outcome: "done" | "error" | undefined;
    let afterTool = false;
    const apply = (event: ChatEvent) => {
      if (event.type === "done") outcome = "done";
      else if (event.type === "error") {
        outcome = "error";
        patch(turnId, () => ({ status: "failed", error: event.message, tool: undefined }));
      } else if (event.type === "tool") {
        afterTool = true;
        patch(turnId, () => ({ tool: event.name }));
      } else if (event.type === "delta") {
        const separator = afterTool ? "\n\n" : "";
        afterTool = false;
        patch(turnId, (turn) => ({ text: turn.text + (separator && turn.text ? separator : "") + event.text, tool: undefined }));
      } else if (event.type === "results") {
        patch(turnId, (turn) => ({ cards: [...turn.cards, ...event.items], total: turn.total + event.total, tool: undefined }));
      } else if (event.type === "draft") {
        patch(turnId, (turn) => ({ drafts: [...turn.drafts, event.draft], tool: undefined }));
      }
    };
    try {
      const res = await send(
        "POST",
        "ai-assistant/chat",
        { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, messages },
        user?.id,
        abort.signal,
      );
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffered = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        for (let end = buffered.indexOf("\n"); end !== -1; end = buffered.indexOf("\n")) {
          const line = buffered.slice(0, end).trim();
          buffered = buffered.slice(end + 1);
          if (line) apply(JSON.parse(line) as ChatEvent);
        }
      }
      if (!outcome) patch(turnId, () => ({ status: "failed", error: t("lost"), tool: undefined }));
      else if (outcome === "done") patch(turnId, () => ({ status: "done", tool: undefined }));
    } catch (error) {
      if (abort.signal.aborted) patch(turnId, () => ({ status: "stopped", tool: undefined }));
      else patch(turnId, () => ({ status: "failed", error: failureText(error), tool: undefined }));
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  };

  const ask = (text: string) => {
    const question = text.trim();
    if (!question || busy) return false;
    const abort = new AbortController();
    controller.current = abort;
    const turnId = nextId.current++;
    const messages = history(question);
    setTurns((current) => [
      ...current,
      { role: "user", text: question },
      { role: "assistant", id: turnId, text: "", cards: [], total: 0, drafts: [], status: "answering" },
    ]);
    void run(abort, messages, turnId);
    return true;
  };

  const value: AssistantChat = {
    turns,
    busy,
    ask,
    stop: () => controller.current?.abort(),
    clear: () => {
      controller.current?.abort();
      setTurns([]);
    },
    setCreated: (turnId, draftIndex, created) =>
      patch(turnId, (turn) => ({ drafts: turn.drafts.map((draft, i) => (i === draftIndex ? { ...draft, created } : draft)) })),
  };

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAssistantChat(): AssistantChat {
  const value = useContext(Context);
  if (!value) throw new Error("useAssistantChat is used outside AssistantChatProvider");
  return value;
}
