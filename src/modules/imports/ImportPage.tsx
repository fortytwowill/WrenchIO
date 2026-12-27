// Spreadsheet import: choose a file, match its columns, review, import.
import { Alert, Button, FileButton, Group, List, Select, SimpleGrid, Stack, Stepper, Table, Text } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { useGet } from "../../api/hooks";
import type { CustomFieldDefinition } from "../../components/CustomFields";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { failureText } from "../../api/client";
import { languageCode } from "../../i18n/language";
import { formatNumber } from "../../lib/format";
import { CSV_PERMISSION, type CsvEntity } from "../../app/permissions";
import {
  columnsOf,
  decode,
  ENTITIES,
  guessMapping,
  mappingProblems,
  readSheet,
  type Mapping,
  type Sheet,
} from "./mapping";
import { importIssues, sendImport } from "./send";

const PREVIEW_ROWS = 10;

export default function ImportPage() {
  const { t } = useTranslation("imports");
  const { canCreate } = useAuth();
  const navigate = useNavigate();
  const param = useParams().entity;
  const allowed = (Object.keys(CSV_PERMISSION) as CsvEntity[]).filter((e) => canCreate(CSV_PERMISSION[e]));
  const entity = allowed.find((e) => e === param) ?? allowed[0];

  if (!entity) return <Forbidden />;
  return (
    <Stack>
      <PageHeader title={t("title")} back={`/${entity}`} />
      <Select
        label={t("what")}
        allowDeselect={false}
        value={entity}
        data={allowed.map((e) => ({ value: e, label: t(`entities.${e}`) }))}
        onChange={(e) => e && navigate(`/imports/${e}`, { replace: true })}
        maw={360}
      />
      {/* Remounted per record type, so a file is never matched against the wrong fields. */}
      <Wizard key={entity} entity={entity} />
    </Stack>
  );
}

function Wizard({ entity }: { entity: CsvEntity }) {
  const { t, i18n } = useTranslation("imports");
  const client = useQueryClient();
  const definitions = useGet<CustomFieldDefinition[]>("custom-fields");
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<{ name: string; sheet: Sheet } | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});

  const fieldsOf = ENTITIES[entity] === "PREVENTIVE_MAINTENANCE" ? "WORK_ORDER" : ENTITIES[entity];
  const custom = (definitions.data ?? []).filter((f) => f.entityType === fieldsOf);
  const targets = [
    ...columnsOf(entity).map((c) => ({ value: c.key, label: t(`fields.${c.key}`) + (c.required ? " *" : "") })),
    ...custom.map((f) => ({ value: `customField_${f.id}`, label: f.label })),
  ];
  const labelOf = (key: string) => targets.find((x) => x.value === key)?.label ?? key;

  const send = useMutation({
    mutationFn: () => sendImport(entity, file!.name, file!.sheet.text, mapping),
    onSuccess: () => client.invalidateQueries(),
  });

  const issues = importIssues(send.error);

  const choose = async (chosen: File | null) => {
    if (!chosen) return;
    const sheet = readSheet(decode(await chosen.arrayBuffer()));
    setFile({ name: chosen.name, sheet });
    setMapping(guessMapping(entity, sheet.headers, custom));
    send.reset();
    if (sheet.headers.length && sheet.rows.length) setStep(1);
  };

  const problems = file ? mappingProblems(entity, file.sheet.headers, mapping) : null;
  const blocked =
    !problems || [problems.duplicateHeaders, problems.duplicateFields, problems.missing].some((list) => list.length > 0);
  const mapped = file ? file.sheet.headers.flatMap((header, index) => (mapping[header] ? [{ header, index }] : [])) : [];
  const template = `/api/import/download-template?language=${languageCode(i18n.language)}&importEntity=${ENTITIES[entity]}`;

  if (send.data) {
    return (
      <Stack align="flex-start">
        <Alert color="green" role="status">
          {t("done", { created: formatNumber(send.data.created), updated: formatNumber(send.data.updated) })}
        </Alert>
        <Button component={Link} to={`/${entity}`}>
          {t("viewRecords")}
        </Button>
      </Stack>
    );
  }

  return (
    <Stack>
      <Stepper active={step} onStepClick={setStep} allowNextStepsSelect={false} size="sm">
        <Stepper.Step label={t("steps.file")} />
        <Stepper.Step label={t("steps.match")} />
        <Stepper.Step label={t("steps.review")} />
      </Stepper>

      {step === 0 && (
        <Stack align="flex-start">
          <Text>{t("fileHelp")}</Text>
          <Group>
            <FileButton onChange={(f) => void choose(f)} accept=".csv,text/csv">
              {(props) => (
                <Button {...props} leftSection={<FileUp aria-hidden size={16} />}>
                  {t("chooseFile")}
                </Button>
              )}
            </FileButton>
            <Button variant="default" component="a" href={template} download leftSection={<Download aria-hidden size={16} />}>
              {t("template")}
            </Button>
          </Group>
          {file && !file.sheet.rows.length && <Alert color="red">{t("emptyFile", { name: file.name })}</Alert>}
        </Stack>
      )}

      {step === 1 && file && problems && (
        <Stack>
          <Text>{t("matchHelp")}</Text>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {file.sheet.headers.map((header, index) => (
              <Select
                key={index}
                label={header || t("unnamedColumn", { number: index + 1 })}
                description={t("sample", { value: file.sheet.rows[0]?.[index] ?? "" })}
                placeholder={t("ignore")}
                clearable
                searchable
                data={targets}
                value={mapping[header] ?? null}
                onChange={(key) =>
                  setMapping((old) => {
                    const next = { ...old };
                    if (key) next[header] = key;
                    else delete next[header];
                    return next;
                  })
                }
              />
            ))}
          </SimpleGrid>
          {blocked && (
            <Alert color="yellow" role="alert">
              {problems.missing.length > 0 && <Text>{t("missing", { fields: problems.missing.map(labelOf).join(", ") })}</Text>}
              {problems.duplicateFields.length > 0 && (
                <Text>{t("duplicateFields", { fields: problems.duplicateFields.map(labelOf).join(", ") })}</Text>
              )}
              {problems.duplicateHeaders.length > 0 && (
                <Text>{t("duplicateHeaders", { headers: problems.duplicateHeaders.join(", ") })}</Text>
              )}
            </Alert>
          )}
          <Group justify="space-between">
            <Button variant="default" onClick={() => setStep(0)}>
              {t("common:actions.back")}
            </Button>
            <Button disabled={blocked} onClick={() => setStep(2)}>
              {t("next")}
            </Button>
          </Group>
        </Stack>
      )}

      {step === 2 && file && (
        <Stack>
          <Text>{t("reviewHelp", { total: file.sheet.rows.length, shown: Math.min(PREVIEW_ROWS, file.sheet.rows.length) })}</Text>
          {send.error && (
            <Alert color="red" role="alert" title={failureText(send.error)}>
              {issues.length > 0 && (
                <List size="sm">
                  {issues.slice(0, 50).map((issue, i) => (
                    <List.Item key={i}>
                      {[issue.row && t("row", { row: issue.row }), issue.column, issue.message].filter(Boolean).join(" · ")}
                    </List.Item>
                  ))}
                </List>
              )}
            </Alert>
          )}
          <Table.ScrollContainer minWidth={Math.max(320, mapped.length * 140)}>
            <Table withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  {mapped.map(({ header }) => (
                    <Table.Th key={header}>{labelOf(mapping[header]!)}</Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {file.sheet.rows.slice(0, PREVIEW_ROWS).map((row, r) => (
                  <Table.Tr key={r}>
                    {mapped.map(({ header, index }) => (
                      <Table.Td key={header}>{row[index]}</Table.Td>
                    ))}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          <Group justify="space-between">
            <Button variant="default" onClick={() => setStep(1)}>
              {t("common:actions.back")}
            </Button>
            <Button loading={send.isPending} onClick={() => send.mutate()}>
              {t("run")}
            </Button>
          </Group>
        </Stack>
      )}
    </Stack>
  );
}
