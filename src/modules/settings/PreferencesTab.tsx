import { ColorInput, Grid, NumberInput, Select, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGet } from "../../api/hooks";
import { Empty, Failed, Loading } from "../../components/States";
import { languageOptions } from "./languages";
import { usePreferences, useSavePreferences, type Preferences } from "./preferences";
import { SaveForm } from "./SaveForm";

type Currency = { id: number; name: string; code: string };

const BUSINESS_TYPES = [
  "BUILDING_MANAGEMENT",
  "CHURCH_MANAGEMENT",
  "CITY_MAINTENANCE",
  "EQUIPMENT_MANAGEMENT",
  "FACILITY_MANAGEMENT",
  "FARMING_MAINTENANCE",
  "FLEET_MANAGEMENT",
  "GENERAL_ASSET_MANAGEMENT",
  "GYM_FITNESS_MAINTENANCE",
  "HOSPITALITY",
  "MANUFACTURING_MANAGEMENT",
  "PHYSICAL_ASSET_MANAGEMENT",
  "PROPERTY_MANAGEMENT",
  "RESTAURANT_MANAGEMENT",
  "SCHOOL_MAINTENANCE",
] as const;

export default function PreferencesTab() {
  const prefs = usePreferences();
  const currencies = useGet<Currency[]>("currencies");
  const error = prefs.error ?? currencies.error;
  if (error) return <Failed error={error} onRetry={() => void Promise.all([prefs.refetch(), currencies.refetch()])} />;
  if (!prefs.data || !currencies.data) return <Loading />;
  const current = prefs.data[0];
  if (!current) return <Empty />;
  return <PreferencesForm key={current.id} prefs={current} currencies={currencies.data} />;
}

function PreferencesForm({ prefs, currencies }: { prefs: Preferences; currencies: Currency[] }) {
  const { t } = useTranslation("settings");
  const save = useSavePreferences(prefs.id);
  const [language, setLanguage] = useState<string | null>(prefs.language);
  const [currency, setCurrency] = useState<string | null>(String(prefs.currency.id));
  const [dateFormat, setDateFormat] = useState<string | null>(prefs.dateFormat);
  const [timeZone, setTimeZone] = useState<string | null>(prefs.timeZone);
  const [businessType, setBusinessType] = useState<string | null>(prefs.businessType);
  const [days, setDays] = useState<number | string>(prefs.daysBeforePrevMaintNotification);
  const [separator, setSeparator] = useState(prefs.csvSeparator);
  const [color, setColor] = useState(prefs.color ?? "");

  return (
    <SaveForm
      onSave={() =>
        save.mutateAsync({
          language: language ?? prefs.language,
          currency: { id: Number(currency) },
          dateFormat: dateFormat as Preferences["dateFormat"],
          timeZone: timeZone ?? prefs.timeZone,
          businessType,
          daysBeforePrevMaintNotification: Number(days) || 0,
          csvSeparator: separator,
          color: color || null,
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
            data={(["MMDDYY", "DDMMYY"] as const).map((value) => ({ value, label: t(`preferences.dateFormats.${value}`) }))}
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
            data={Intl.supportedValuesOf("timeZone")}
            value={timeZone}
            onChange={setTimeZone}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <Select
            label={t("preferences.businessType")}
            searchable
            data={BUSINESS_TYPES.map((value) => ({ value, label: t(`preferences.businessTypes.${value}`) }))}
            value={businessType}
            onChange={setBusinessType}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <NumberInput
            label={t("preferences.pmDays")}
            min={0}
            allowDecimal={false}
            required
            value={days}
            onChange={setDays}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <TextInput
            label={t("preferences.csvSeparator")}
            maxLength={1}
            required
            value={separator}
            onChange={(e) => setSeparator(e.currentTarget.value)}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6 }}>
          <ColorInput label={t("preferences.color")} value={color} onChange={setColor} />
        </Grid.Col>
      </Grid>
    </SaveForm>
  );
}
