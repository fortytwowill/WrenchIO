import { Alert, Button, Group, Stack, Text, TextInput } from "@mantine/core";
import { Html5Qrcode } from "html5-qrcode";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { api } from "../../api/client";
import { PageHeader } from "../../components/PageHeader";

const READER_ID = "scan-reader";
type CameraState = "starting" | "scanning" | "denied" | "unavailable";

/** Serialises camera start/stop so a fast unmount/remount never leaves two streams open. */
let cameraQueue: Promise<void> = Promise.resolve();

/** The path of one of our QR codes (an absolute URL on this site), or null. */
export function assetPathFromCode(code: string, origin: string): string | null {
  try {
    const url = new URL(code, origin);
    if (url.origin !== origin) return null;
    const match = /^\/assets\/(\d+)$/.exec(url.pathname);
    return match ? `/assets/${match[1]}` : null;
  } catch {
    return null;
  }
}

export default function ScanPage() {
  const { t } = useTranslation("scan");
  const navigate = useNavigate();
  const [camera, setCamera] = useState<CameraState>("starting");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const handling = useRef(false);

  const open = async (raw: string) => {
    const code = raw.trim();
    if (!code || handling.current) return;
    handling.current = true;
    setBusy(true);
    setError(null);
    const path = assetPathFromCode(code, window.location.origin);
    if (path) {
      navigate(path);
      return;
    }
    try {
      const asset = await api.get<{ id: number }>(`assets/barcode?data=${encodeURIComponent(code)}`);
      navigate(`/assets/${asset.id}`);
    } catch (e) {
      setError((e instanceof Error && e.message) || t("lookupFailed"));
      setBusy(false);
      handling.current = false;
    }
  };

  // The camera handler is created once per attempt; keep it pointing at the latest `open`.
  const handler = useRef(open);
  handler.current = open;

  useEffect(() => {
    const scanner = new Html5Qrcode(READER_ID);
    let active = true;
    const start = cameraQueue.then(async () => {
      if (!active) return;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("unavailable");
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => void handler.current(text),
        () => {},
      );
      if (!active) {
        await scanner.stop();
        return;
      }
      setCamera("scanning");
    });
    cameraQueue = start.catch(() => {});
    start.catch((e: unknown) => {
      if (!active) return;
      const message = e instanceof Error ? `${e.name} ${e.message}` : String(e);
      setCamera(/NotAllowed|Permission|denied/i.test(message) ? "denied" : "unavailable");
    });
    return () => {
      active = false;
      // Release the camera once any pending start has settled.
      cameraQueue = cameraQueue
        .then(async () => {
          if (scanner.isScanning) await scanner.stop();
          scanner.clear();
        })
        .catch(() => {});
    };
  }, [attempt]);

  return (
    <Stack>
      <PageHeader title={t("title")} />
      <Text c="dimmed">{t("hint")}</Text>

      {camera === "denied" && <Alert color="orange">{t("denied")}</Alert>}
      {camera === "unavailable" && <Alert color="orange">{t("unavailable")}</Alert>}
      {camera === "starting" && <Text size="sm">{t("starting")}</Text>}
      {camera === "scanning" && <Text size="sm">{t("scanning")}</Text>}

      <div
        id={READER_ID}
        style={{ width: "100%", maxWidth: 420, display: camera === "denied" || camera === "unavailable" ? "none" : "block" }}
      />
      {(camera === "denied" || camera === "unavailable") && (
        <Group>
          <Button variant="default" onClick={() => { setCamera("starting"); setAttempt((n) => n + 1); }}>
            {t("retry")}
          </Button>
        </Group>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void open(manual);
        }}
      >
        <Stack maw={420}>
          <TextInput
            label={t("manualLabel")}
            value={manual}
            onChange={(e) => setManual(e.currentTarget.value)}
            autoComplete="off"
            autoCapitalize="characters"
          />
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <Group>
            <Button type="submit" loading={busy} disabled={!manual.trim()}>
              {t("manualSubmit")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Stack>
  );
}
