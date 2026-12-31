import { Alert, Box, Button, Group, Stack, Text, Textarea } from "@mantine/core";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { useGet } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { PermissionEntity } from "../../app/permissions";
import { Empty, Failed, Loading } from "../../components/States";
import { PageHeader } from "../../components/PageHeader";
import { useAssistantChat, type Turn } from "./chat";
import { DraftCard, RecordCard } from "./cards";

export default function AssistantPage() {
  const { t } = useTranslation("ai-assistant");
  const { canView } = useAuth();
  const location = useLocation();
  const setting = useGet<{ enabled: boolean }>("ai-assistant");
  const chat = useAssistantChat();
  const [question, setQuestion] = useState("");
  const composer = useRef<HTMLTextAreaElement>(null);
  const lastQuestion = useRef<HTMLDivElement>(null);
  const lastQuestionIndex = chat.turns.map((turn) => turn.role).lastIndexOf("user");

  useEffect(() => {
    composer.current?.focus();
  }, [location.key]);

  // A new question starts at the top of the screen, so the answer reads from its beginning.
  useEffect(() => {
    lastQuestion.current?.scrollIntoView({ block: "start" });
  }, [chat.turns.length]);

  if (setting.isError) return <Failed error={setting.error} onRetry={() => void setting.refetch()} />;
  if (!setting.data) return <Loading />;

  if (!setting.data.enabled) {
    return (
      <>
        <PageHeader title={t("title")} />
        <Empty
          message={t("notSetUp")}
          action={
            canView(PermissionEntity.SETTINGS) && (
              <Button variant="default" component={Link} to="/settings?tab=aiAssistant">
                {t("setUp")}
              </Button>
            )
          }
        />
      </>
    );
  }

  const ask = (text: string) => {
    if (chat.ask(text)) setQuestion("");
  };
  const suggestions = [
    { key: "suggestOpen", show: true },
    { key: "suggestOverdue", show: true },
    { key: "suggestLowStock", show: canView(PermissionEntity.PARTS_AND_MULTIPARTS) },
    { key: "suggestDraft", show: true },
  ] as const;

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          chat.turns.length > 0 && (
            <Button variant="default" onClick={chat.clear}>
              {t("newChat")}
            </Button>
          )
        }
      />
      <Stack gap="md">
        {chat.turns.length === 0 && (
          <Stack gap="sm">
            <Text>{t("intro")}</Text>
            <Group gap="xs" wrap="wrap">
              {suggestions
                .filter((s) => s.show)
                .map((s) => (
                  <Button key={s.key} variant="light" onClick={() => ask(t(s.key))}>
                    {t(s.key)}
                  </Button>
                ))}
            </Group>
          </Stack>
        )}

        <Stack gap="md" role="log" aria-label={t("conversation")} aria-busy={chat.busy}>
          {chat.turns.map((turn, index) => (
            <Message key={index} turn={turn} innerRef={index === lastQuestionIndex ? lastQuestion : undefined} />
          ))}
        </Stack>

        <Group align="flex-end" wrap="nowrap">
          <Textarea
            ref={composer}
            aria-label={t("question")}
            placeholder={t("placeholder")}
            autosize
            minRows={1}
            maxRows={6}
            maxLength={4000}
            value={question}
            onChange={(event) => setQuestion(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                ask(question);
              }
            }}
            style={{ flex: 1 }}
          />
          {chat.busy ? (
            <Button color="gray" onClick={chat.stop}>
              {t("stop")}
            </Button>
          ) : (
            <Button onClick={() => ask(question)} disabled={!question.trim()}>
              {t("send")}
            </Button>
          )}
        </Group>
        <Text size="xs" c="dimmed">
          {t("privacy")}
        </Text>
      </Stack>
    </>
  );
}

function Message({ turn, innerRef }: { turn: Turn; innerRef?: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation("ai-assistant");
  if (turn.role === "user") {
    return (
      <Box ref={innerRef}>
        <Text size="xs" c="dimmed">
          {t("user")}
        </Text>
        <Text style={{ whiteSpace: "pre-wrap" }}>{turn.text}</Text>
      </Box>
    );
  }
  const working = turn.status === "answering" && turn.tool ? (turn.tool.startsWith("draft_") ? t("drafting") : t("looking")) : undefined;
  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        {t("assistant")}
      </Text>
      {turn.text && <Text style={{ whiteSpace: "pre-wrap" }}>{turn.text}</Text>}
      {working && <Text size="sm" c="dimmed">{working}</Text>}
      {turn.cards.length > 0 && (
        <Stack gap="xs">
          {turn.cards.map((card) => (
            <RecordCard key={`${card.kind}-${card.id}`} card={card} />
          ))}
          {turn.total > turn.cards.length && <Text size="sm" c="dimmed">{t("more", { shown: turn.cards.length, total: turn.total })}</Text>}
        </Stack>
      )}
      {turn.drafts.map((draft, index) => (
        <DraftCard key={index} draft={draft} turnId={turn.id} index={index} />
      ))}
      {turn.status === "stopped" && <Text size="sm" c="dimmed">{t("stopped")}</Text>}
      {turn.status === "failed" && (
        <Alert color="red" role="alert">
          {turn.error}
        </Alert>
      )}
    </Stack>
  );
}
