import { Avatar, Button, Card, FileButton, Grid, Group, NumberInput, PasswordInput, Select, Stack, Text, TextInput, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Me } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { uploadFiles } from "../../components/Files";
import { Failed, Loading } from "../../components/States";
import { localeFromTag } from "../../i18n/locales";
import { formatNumber } from "../../lib/format";
import { languageOptions } from "./languages";
import { SaveForm } from "./SaveForm";
import { usePasswordMin } from "../auth/password-rule";

type Profile = {
  id: number;
  firstName: string;
  lastName: string;
  phone?: string | null;
  jobTitle?: string | null;
  rate: number;
  language?: string | null;
  image?: { id: number; url: string } | null;
};

export function AccountProfile({ me }: { me: Me }) {
  const profile = useGet<Profile>(`users/${me.id}`);
  if (profile.isError) return <Failed error={profile.error} onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <Loading />;
  return (
    <Stack>
      <ProfileForm key={profile.data.id} profile={profile.data} />
      <Activity />
    </Stack>
  );
}

const blankToNull = (s: string) => s.trim() || null;

/** The API sets omitted fields to null, so every write sends the whole profile. */
const profileBody = (p: Profile) => ({
  firstName: p.firstName,
  lastName: p.lastName,
  phone: p.phone ?? null,
  jobTitle: p.jobTitle ?? null,
  rate: p.rate,
  language: p.language,
  image: p.image ? { id: p.image.id } : null,
});

function ProfileForm({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation("settings");
  // Invalidates the signed-in user too, so the account menu shows the new name.
  const save = useWrite((body: Record<string, unknown>) => api.patch(`users/${profile.id}`, body), "users", "auth");
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [jobTitle, setJobTitle] = useState(profile.jobTitle ?? "");
  const [rate, setRate] = useState<number | string>(profile.rate);
  const [language, setLanguage] = useState<string | null>(profile.language ?? "EN");
  const [uploading, setUploading] = useState(false);

  const photo = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const [uploaded] = await uploadFiles([file], "IMAGE");
      await save.mutateAsync({ ...profileBody(profile), image: { id: uploaded!.id } });
    } catch (e) {
      notifications.show({ color: "red", message: (e instanceof Error && e.message) || t("common:state.error") });
    }
    setUploading(false);
  };

  return (
    <Stack>
      <Group>
        <Avatar src={profile.image?.url} alt={t("profile.photo")} size={72} radius="xl" />
        <FileButton onChange={(file) => void photo(file)} accept="image/*">
          {(props) => (
            <Button {...props} variant="default" loading={uploading}>
              {t("profile.changePhoto")}
            </Button>
          )}
        </FileButton>
      </Group>
      <SaveForm
        onSave={async () => {
          await save.mutateAsync({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            phone: blankToNull(phone),
            jobTitle: blankToNull(jobTitle),
            rate: Number(rate) || 0,
            language,
            image: profile.image ? { id: profile.image.id } : null,
          });
          if (language !== profile.language) await i18n.changeLanguage(localeFromTag(language));
        }}
      >
        <Grid>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput label={t("profile.firstName")} required value={firstName} onChange={(e) => setFirstName(e.currentTarget.value)} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput label={t("profile.lastName")} required value={lastName} onChange={(e) => setLastName(e.currentTarget.value)} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput type="tel" label={t("profile.phone")} value={phone} onChange={(e) => setPhone(e.currentTarget.value)} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput label={t("profile.jobTitle")} value={jobTitle} onChange={(e) => setJobTitle(e.currentTarget.value)} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <NumberInput label={t("profile.rate")} min={0} allowDecimal={false} value={rate} onChange={setRate} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <Select
              label={t("profile.language")}
              required
              allowDeselect={false}
              data={languageOptions()}
              value={language}
              onChange={setLanguage}
            />
          </Grid.Col>
        </Grid>
      </SaveForm>
    </Stack>
  );
}

/** Work orders this person has created and completed. */
function Activity() {
  const { t } = useTranslation("settings");
  const stats = useGet<{ created: number; completed: number }>("analytics/users/me/work-orders/overview");
  if (!stats.data) return stats.isError ? <Failed error={stats.error} onRetry={() => void stats.refetch()} /> : <Loading rows={1} />;
  return (
    <Card withBorder>
      <Title order={2} size="h4" mb="xs">
        {t("activity.title")}
      </Title>
      <Text>{t("activity.created", { value: formatNumber(stats.data.created) })}</Text>
      <Text>{t("activity.completed", { value: formatNumber(stats.data.completed) })}</Text>
    </Card>
  );
}

export function AccountPassword() {
  const { t } = useTranslation("settings");
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const passwordMin = usePasswordMin();

  return (
    <SaveForm
      submitLabel={t("password.submit")}
      onSave={async () => {
        if (newPassword !== confirm) throw new Error(t("password.mismatch"));
        // The server ends the other sessions and renews this one.
        await api.post("auth/updatepwd", { oldPassword, newPassword });
        setOldPassword("");
        setNewPassword("");
        setConfirm("");
      }}
    >
      <PasswordInput
        label={t("password.current")}
        autoComplete="current-password"
        required
        value={oldPassword}
        onChange={(e) => setOldPassword(e.currentTarget.value)}
      />
      <PasswordInput
        label={t("password.new")}
        description={t("password.rule", { min: passwordMin })}
        autoComplete="new-password"
        minLength={passwordMin}
        required
        value={newPassword}
        onChange={(e) => setNewPassword(e.currentTarget.value)}
      />
      <PasswordInput
        label={t("password.confirm")}
        autoComplete="new-password"
        required
        value={confirm}
        onChange={(e) => setConfirm(e.currentTarget.value)}
      />
    </SaveForm>
  );
}
