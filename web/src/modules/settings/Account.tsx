import { Grid, NumberInput, PasswordInput, Select, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Me } from "../../app/auth";
import { api, tokens } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { Failed, Loading } from "../../components/States";
import { languageOptions } from "./languages";
import { SaveForm } from "./SaveForm";

type Profile = {
  id: number;
  firstName: string;
  lastName: string;
  phone?: string | null;
  jobTitle?: string | null;
  rate: number;
  language?: string | null;
  image?: { id: number } | null;
};
type AuthResponse = { accessToken: string; refreshToken: string };

export function AccountProfile({ me }: { me: Me }) {
  const profile = useGet<Profile>(`users/${me.id}`);
  if (profile.isError) return <Failed error={profile.error} onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <Loading />;
  return <ProfileForm key={profile.data.id} profile={profile.data} />;
}

const blankToNull = (s: string) => s.trim() || null;

function ProfileForm({ profile }: { profile: Profile }) {
  const { t } = useTranslation("settings");
  // Invalidates the signed-in user too, so the account menu shows the new name.
  const save = useWrite(
    (body: Record<string, unknown>) => api.patch(`users/${profile.id}`, body),
    "users",
    "auth",
  );
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [jobTitle, setJobTitle] = useState(profile.jobTitle ?? "");
  const [rate, setRate] = useState<number | string>(profile.rate);
  const [language, setLanguage] = useState<string | null>(profile.language ?? "EN");

  return (
    <SaveForm
      onSave={() =>
        // The API sets omitted fields to null, so every field is sent, including the current language and image.
        save.mutateAsync({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: blankToNull(phone),
          jobTitle: blankToNull(jobTitle),
          rate: Number(rate) || 0,
          language,
          image: profile.image ? { id: profile.image.id } : null,
        })
      }
    >
      <Grid>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <TextInput label={t("profile.firstName")} required value={firstName} onChange={(e) => setFirstName(e.currentTarget.value)} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <TextInput label={t("profile.lastName")} required value={lastName} onChange={(e) => setLastName(e.currentTarget.value)} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <TextInput label={t("profile.phone")} value={phone} onChange={(e) => setPhone(e.currentTarget.value)} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <TextInput label={t("profile.jobTitle")} value={jobTitle} onChange={(e) => setJobTitle(e.currentTarget.value)} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <NumberInput label={t("profile.rate")} min={0} value={rate} onChange={setRate} />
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
  );
}

export function AccountPassword() {
  const { t } = useTranslation("settings");
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  return (
    <SaveForm
      submitLabel={t("password.submit")}
      onSave={async () => {
        if (newPassword !== confirm) throw new Error(t("password.mismatch"));
        // The server ends the other sessions and returns a fresh token pair for this one.
        const res = await api.post<AuthResponse>("auth/updatepwd", { oldPassword, newPassword });
        tokens.set(res.accessToken, res.refreshToken);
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
        description={t("password.rule")}
        autoComplete="new-password"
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
