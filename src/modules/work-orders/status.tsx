// Status changes (queued when offline) and the completion dialog, shared by the detail page and the board.
import { Button, Input, Stack, Textarea } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSendOrQueue } from "../../api/offline";
import { FormModal } from "../../components/FormModal";
import type { StatusStatus } from "../../../server/lib/enums";
import { getKey } from "../../api/hooks";
import type { WorkOrder } from "./api";

export function useStatusChange(wo: WorkOrder) {
  const sendOrQueue = useSendOrQueue();
  const client = useQueryClient();
  // Works with no signal: the new status shows at once and is sent later.
  return async (body: { status: StatusStatus; feedback?: string; signature?: string }) => {
    const path = `work-orders/${wo.id}`;
    const result = await sendOrQueue({
      method: "patch",
      path: `${path}/change-status`,
      body,
      refresh: ["work-orders", "labors"],
    });
    if (result === "queued")
      client.setQueryData<WorkOrder>(getKey(path), (old) => old && { ...old, status: body.status });
  };
}

export function CompleteForm({
  wo,
  onSubmit,
  onClose,
}: {
  wo: WorkOrder;
  onSubmit: (body: { feedback?: string; signature?: string }) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation("work-orders");
  const [feedback, setFeedback] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("complete.title")}
      submitLabel={t("actions.complete")}
      onSubmit={() => onSubmit({ feedback: feedback.trim() || undefined, signature: signature ?? undefined })}
    >
      <Textarea
        label={t("complete.feedback")}
        autosize
        minRows={2}
        value={feedback}
        onChange={(e) => setFeedback(e.currentTarget.value)}
      />
      <Input.Wrapper label={t("complete.signature")} description={wo.requiredSignature ? t("complete.signatureRequired") : undefined}>
        <SignaturePad onChange={setSignature} />
      </Input.Wrapper>
    </FormModal>
  );
}

/** Finger or mouse drawing. Emits a PNG data URL, or null after clearing. */
function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const { t } = useTranslation("work-orders");
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const el = canvas.current!;
    const box = el.getBoundingClientRect();
    return [((e.clientX - box.left) * el.width) / box.width, ((e.clientY - box.top) * el.height) / box.height] as const;
  };
  const ctx = () => canvas.current!.getContext("2d")!;

  return (
    <Stack gap={4}>
      <canvas
        ref={canvas}
        width={600}
        height={180}
        aria-label={t("complete.signature")}
        style={{ width: "100%", height: 180, border: "1px solid var(--mantine-color-default-border)", borderRadius: 8, touchAction: "none", background: "white" }}
        onPointerDown={(e) => {
          drawing.current = true;
          const [x, y] = at(e);
          const c = ctx();
          c.lineWidth = 2.5;
          c.lineCap = "round";
          c.strokeStyle = "#111";
          c.beginPath();
          c.moveTo(x, y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const [x, y] = at(e);
          ctx().lineTo(x, y);
          ctx().stroke();
        }}
        onPointerUp={() => {
          if (!drawing.current) return;
          drawing.current = false;
          onChange(canvas.current!.toDataURL("image/png"));
        }}
      />
      <Button
        variant="subtle"
        size="compact-sm"
        style={{ alignSelf: "flex-start" }}
        onClick={() => {
          const el = canvas.current!;
          ctx().clearRect(0, 0, el.width, el.height);
          onChange(null);
        }}
      >
        {t("complete.clearSignature")}
      </Button>
    </Stack>
  );
}
