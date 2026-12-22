import { Grid, Select, Stack, Tabs, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useAuth, type Me } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { FilePicker, type UploadedFile } from "../../components/Files";
import { PageHeader } from "../../components/PageHeader";
import { Empty, Failed, Loading } from "../../components/States";
import { PermissionEntity } from "../../models/owns/role";
import { AccountProfile, AccountPassword } from "./Account";
import { languageOptions } from "./languages";
import { SaveForm } from "./SaveForm";

type Currency = { id: number; name: string; code: string };
type Preferences = {
  id: number;
  language: string;
  dateFormat: "MMDDYY" | "DDMMYY";
  currency: Currency;
  timeZone: string;
};
type Company = {
  id: number;
  name: string;
  address?: string | null;
  phone?: string | null;
  website?: string | null;
  email?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  logo?: UploadedFile | null;
};

const TABS = ["company", "preferences", "profile", "password"] as const;
type Tab = (typeof TABS)[number];

/** Company settings need the SETTINGS permission; the profile and password tabs are for every signed-in user. */
export default function Settings() {
  const { t } = useTranslation("settings");
  const { user, canView } = useAuth();
  const [params, setParams] = useSearchParams();
  if (!user) return null;

  const tabs: Tab[] = canView(PermissionEntity.SETTINGS) ? [...TABS] : ["profile", "password"];
  const tab = tabs.find((x) => x === params.get("tab")) ?? tabs[0]!;
  const selectTab = (value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", value ?? tabs[0]!);
        return next;
      },
      { replace: true },
    );

  return (
    <Stack>
      <PageHeader title={t("title")} />
      <Tabs value={tab} onChange={selectTab}>
        <Tabs.List style={{ flexWrap: "wrap" }}>
          {tabs.map((x) => (
            <Tabs.Tab key={x} value={x}>
              {t(`tabs.${x}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      {tab === "company" && <CompanyTab me={user} />}
      {tab === "preferences" && <PreferencesTab />}
      {tab === "profile" && <AccountProfile me={user} />}
      {tab === "password" && <AccountPassword />}
    </Stack>
  );
}

function CompanyTab({ me }: { me: Me }) {
  const company = useGet<Company>(`companies/${me.companyId}`);
  if (company.isError) return <Failed error={company.error} onRetry={() => void company.refetch()} />;
  if (!company.data) return <Loading />;
  return <CompanyForm key={company.data.id} company={company.data} />;
}

type CompanyValues = Omit<Company, "id" | "logo">;
const blankToNull = (s: string) => s.trim() || null;

function CompanyForm({ company }: { company: Company }) {
  const { t } = useTranslation("settings");
  const save = useWrite(
    (body: Record<string, unknown>) => api.patch(`companies/${company.id}`, body),
    "companies",
  );
  const [form, setForm] = useState<CompanyValues>({
    name: company.name,
    address: company.address ?? "",
    phone: company.phone ?? "",
    website: company.website ?? "",
    email: company.email ?? "",
    city: company.city ?? "",
    state: company.state ?? "",
    zipCode: company.zipCode ?? "",
  });
  const [logo, setLogo] = useState<UploadedFile[]>(company.logo ? [company.logo] : []);
  const field = (key: keyof CompanyValues, label: string, required = false) => (
    <TextInput
      label={label}
      required={required}
      value={form[key] ?? ""}
      onChange={(e) => setForm({ ...form, [key]: e.currentTarget.value })}
    />
  );

  return (
    <SaveForm
      onSave={() =>
        // The API sets omitted fields to null, so every field is sent.
        save.mutateAsync({
          name: form.name.trim(),
          address: blankToNull(form.address ?? ""),
          phone: blankToNull(form.phone ?? ""),
          website: blankToNull(form.website ?? ""),
          email: blankToNull(form.email ?? ""),
          city: blankToNull(form.city ?? ""),
          state: blankToNull(form.state ?? ""),
          zipCode: blankToNull(form.zipCode ?? ""),
          logo: logo[0] ? { id: logo[0].id } : null,
        })
      }
    >
      <Grid>
        <Grid.Col span={{ base: 12, sm: 6 }}>{field("name", t("company.name"), true)}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>{field("email", t("company.email"))}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>{field("phone", t("company.phone"))}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>{field("website", t("company.website"))}</Grid.Col>
        <Grid.Col span={12}>{field("address", t("company.address"))}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>{field("city", t("company.city"))}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>{field("state", t("company.state"))}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>{field("zipCode", t("company.zipCode"))}</Grid.Col>
      </Grid>
      <FilePicker value={logo} onChange={(files) => setLogo(files.slice(-1))} type="IMAGE" />
    </SaveForm>
  );
}

function PreferencesTab() {
  const prefs = useGet<Preferences[]>("general-preferences");
  const currencies = useGet<Currency[]>("currencies");
  if (prefs.isError) return <Failed error={prefs.error} onRetry={() => void prefs.refetch()} />;
  if (currencies.isError) return <Failed error={currencies.error} onRetry={() => void currencies.refetch()} />;
  if (!prefs.data || !currencies.data) return <Loading />;
  const current = prefs.data[0];
  if (!current) return <Empty />;
  return <PreferencesForm key={current.id} prefs={current} currencies={currencies.data} />;
}

function PreferencesForm({ prefs, currencies }: { prefs: Preferences; currencies: Currency[] }) {
  const { t } = useTranslation("settings");
  const save = useWrite(
    (body: Record<string, unknown>) => api.patch(`general-preferences/${prefs.id}`, body),
    "general-preferences",
  );
  const [language, setLanguage] = useState<string | null>(prefs.language);
  const [currency, setCurrency] = useState<string | null>(String(prefs.currency.id));
  const [dateFormat, setDateFormat] = useState<string | null>(prefs.dateFormat);
  const [timeZone, setTimeZone] = useState<string | null>(prefs.timeZone);
  const zones = Intl.supportedValuesOf("timeZone");

  return (
    <SaveForm
      onSave={() =>
        save.mutateAsync({
          language,
          currency: { id: Number(currency) },
          dateFormat,
          timeZone,
        })
      }
    >
      <Grid>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <Select
            label={t("preferences.language")}
            required
            allowDeselect={false}
            data={languageOptions()}
            value={language}
            onChange={setLanguage}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <Select
            label={t("preferences.currency")}
            required
            allowDeselect={false}
            searchable
            data={currencies.map((c) => ({ value: String(c.id), label: `${c.name} (${c.code})` }))}
            value={currency}
            onChange={setCurrency}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <Select
            label={t("preferences.dateFormat")}
            required
            allowDeselect={false}
            data={[
              { value: "MMDDYY", label: t("preferences.dateFormats.MMDDYY") },
              { value: "DDMMYY", label: t("preferences.dateFormats.DDMMYY") },
            ]}
            value={dateFormat}
            onChange={setDateFormat}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <Select
            label={t("preferences.timeZone")}
            required
            allowDeselect={false}
            searchable
            data={zones}
            value={timeZone}
            onChange={setTimeZone}
          />
        </Grid.Col>
      </Grid>
    </SaveForm>
  );
}
