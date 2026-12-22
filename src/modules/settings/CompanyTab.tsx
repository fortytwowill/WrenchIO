import { Grid, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { FilePicker, type UploadedFile } from "../../components/Files";
import { Failed, Loading } from "../../components/States";
import { SaveForm } from "./SaveForm";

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
type CompanyValues = Omit<Company, "id" | "logo">;

export default function CompanyTab() {
  const { user } = useAuth();
  const company = useGet<Company>(`companies/${user?.companyId}`, !!user);
  if (company.isError) return <Failed error={company.error} onRetry={() => void company.refetch()} />;
  if (!company.data) return <Loading />;
  return <CompanyForm key={company.data.id} company={company.data} />;
}

const blankToNull = (s: string) => s.trim() || null;

function CompanyForm({ company }: { company: Company }) {
  const { t } = useTranslation("settings");
  const save = useWrite((body: Record<string, unknown>) => api.patch(`companies/${company.id}`, body), "companies");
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
  const field = (key: keyof CompanyValues, required = false) => (
    <TextInput
      label={t(`company.${key}`)}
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
        <Grid.Col span={{ base: 12, sm: 6 }}>{field("name", true)}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>{field("email")}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>{field("phone")}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>{field("website")}</Grid.Col>
        <Grid.Col span={12}>{field("address")}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>{field("city")}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>{field("state")}</Grid.Col>
        <Grid.Col span={{ base: 12, sm: 4 }}>{field("zipCode")}</Grid.Col>
      </Grid>
      <FilePicker value={logo} onChange={(files) => setLogo(files.slice(-1))} type="IMAGE" />
    </SaveForm>
  );
}
