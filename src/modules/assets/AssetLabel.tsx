import { Button, Modal, Stack, Text } from "@mantine/core";
import { Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useTranslation } from "react-i18next";

// Only the label prints: everything else on the page is hidden for the print run.
const PRINT_CSS = `@media print {
  body * { visibility: hidden; }
  #asset-label, #asset-label * { visibility: visible; }
  #asset-label { position: fixed; inset: 0; margin: auto; width: 60mm; text-align: center; }
}`;

export function AssetLabelModal({ id, name, customId, onClose }: { id: number; name: string; customId: string; onClose: () => void }) {
  const { t } = useTranslation("assets");
  const url = `${window.location.origin}/assets/${id}`;
  return (
    <Modal opened onClose={onClose} title={t("qrLabel")} centered>
      <style>{PRINT_CSS}</style>
      <Stack align="center" gap="sm">
        <div id="asset-label" style={{ background: "white", color: "black", padding: 12, textAlign: "center" }}>
          <QRCodeSVG value={url} size={200} marginSize={2} />
          <Text fw={700} c="black" mt="xs">
            {name}
          </Text>
          <Text size="sm" c="black">
            {customId}
          </Text>
        </div>
        <Text size="sm" c="dimmed" ta="center">
          {t("labelHelp")}
        </Text>
        <Button leftSection={<Printer aria-hidden size={16} />} onClick={() => window.print()}>
          {t("printLabel")}
        </Button>
      </Stack>
    </Modal>
  );
}
