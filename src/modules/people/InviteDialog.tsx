import { Button, Checkbox, CopyButton, Modal, Select, Stack, Text, TextInput, Textarea } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useWrite } from "../../api/hooks";
import { FormModal } from "../../components/FormModal";
import type { Role } from "../../models/owns/role";

type InviteBody = { role: { id: number }; emails: string[]; disableSendingEmail: boolean };
/** Returned only for invitations that were not emailed. */
type InviteResult = { links?: { email: string; url: string }[] };

export const useInvite = () => useWrite((body: InviteBody) => api.post<InviteResult>("users/invite", body), "users");

export function InviteDialog({ opened, onClose, roles }: { opened: boolean; onClose: () => void; roles: Role[] }) {
  const { t } = useTranslation("people");
  const [roleId, setRoleId] = useState<string | null>(null);
  const [emails, setEmails] = useState("");
  const [skipEmail, setSkipEmail] = useState(false);
  const invite = useInvite();
  const [links, setLinks] = useState<NonNullable<InviteResult["links"]>>([]);

  return (
    <>
      <FormModal
        opened={opened}
        onClose={onClose}
        title={t("invite")}
        submitLabel={t("sendInvites")}
        onSubmit={async () => {
          const result = await invite.mutateAsync({
            role: { id: Number(roleId) },
            emails: emails.split(/[\s,;]+/).filter(Boolean),
            disableSendingEmail: skipEmail,
          });
          setLinks(result.links ?? []);
          setEmails("");
        }}
      >
        <Select
          label={t("role")}
          required
          allowDeselect={false}
          data={roles.map((r) => ({ value: String(r.id), label: r.name }))}
          value={roleId}
          onChange={setRoleId}
        />
        <Textarea
          label={t("inviteEmails")}
          description={t("inviteHelp")}
          required
          autosize
          minRows={3}
          value={emails}
          onChange={(e) => setEmails(e.currentTarget.value)}
        />
        <Checkbox label={t("skipEmail")} checked={skipEmail} onChange={(e) => setSkipEmail(e.currentTarget.checked)} />
      </FormModal>
      <Modal opened={links.length > 0} onClose={() => setLinks([])} title={t("linksTitle")} closeOnClickOutside={false}>
        <Stack>
          <Text size="sm">{t("linksHelp")}</Text>
          {links.map((link) => (
            <Stack key={link.email} gap={4}>
              <TextInput label={link.email} value={link.url} readOnly onFocus={(e) => e.currentTarget.select()} />
              {/* Browsers only allow copying from HTTPS or localhost. */}
              {window.isSecureContext && (
                <CopyButton value={link.url}>
                  {({ copied, copy }) => (
                    <Button variant="default" onClick={copy}>
                      {copied ? t("copied") : t("copyLink")}
                    </Button>
                  )}
                </CopyButton>
              )}
            </Stack>
          ))}
        </Stack>
      </Modal>
    </>
  );
}
