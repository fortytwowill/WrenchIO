import { ActionIcon, Button, Fieldset, Group, Select, Stack, TextInput } from "@mantine/core";
import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { FormModal } from "../../components/FormModal";
import { ACTIONS, complete, CONDITIONS, family, fromSaved, toBody, TRIGGERS, type Draft, type Trigger } from "./model";
import { RuleValue } from "./RuleValue";

export type Workflow = {
  id: number;
  title: string;
  mainCondition: Trigger;
  secondaryConditions: Record<string, unknown>[];
  action: Record<string, unknown>;
  enabled: boolean;
};

export function WorkflowDialog({ workflow, onClose }: { workflow: Workflow | null; onClose: () => void }) {
  const { t } = useTranslation("workflows");
  const save = useSave<Record<string, unknown>>("workflows");
  const [title, setTitle] = useState(workflow?.title ?? "");
  const [trigger, setTrigger] = useState<Trigger>(workflow?.mainCondition ?? "WORK_ORDER_CREATED");
  const group = family(trigger);
  const [conditions, setConditions] = useState<Draft[]>(() =>
    (workflow?.secondaryConditions ?? []).map((c, i) => fromSaved(c, family(workflow!.mainCondition), "Condition", i)),
  );
  const [action, setAction] = useState<Draft>(() =>
    workflow
      ? fromSaved(workflow.action, family(workflow.mainCondition), "Action", -1)
      : { key: -1, type: ACTIONS.workOrder[0]!, value: null, second: null },
  );
  const nextKey = useRef(conditions.length);
  const vendors = [workflow?.action, ...(workflow?.secondaryConditions ?? [])].flatMap((p) => (p?.vendor ? [p.vendor as { id: number; companyName?: string }] : []));
  const options = (values: string[], labels: string) => values.map((value) => ({ value, label: t(`${labels}.${value}`) }));
  const patch = (key: number, next: Partial<Draft>) =>
    setConditions((all) => all.map((c) => (c.key === key ? { ...c, ...next } : c)));

  const changeTrigger = (next: Trigger) => {
    setTrigger(next);
    // Conditions and actions belong to the kind of record that fires the rule.
    if (family(next) !== group) {
      setConditions([]);
      setAction({ key: -1, type: ACTIONS[family(next)][0]!, value: null, second: null });
    }
  };

  return (
    <FormModal
      opened
      onClose={onClose}
      title={t(workflow ? "edit" : "add")}
      onSubmit={async () => {
        if (![...conditions, action].every((d) => complete(d, group))) throw new Error(t("incomplete"));
        await save.mutateAsync({
          id: workflow?.id,
          values: {
            title: title.trim(),
            mainCondition: trigger,
            secondaryConditions: conditions.map((c) => toBody(c, group, "Condition")),
            action: toBody(action, group, "Action"),
          },
        });
      }}
    >
      <TextInput label={t("name")} required value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
      <Select
        label={t("when")}
        allowDeselect={false}
        data={options([...TRIGGERS], "triggers")}
        value={trigger}
        onChange={(v) => changeTrigger(v as Trigger)}
      />
      {conditions.map((condition) => (
        <Fieldset key={condition.key} legend={t("if")}>
          <Stack gap="xs">
            <Group wrap="nowrap" align="flex-end" gap="xs">
              <Select
                label={t("condition")}
                allowDeselect={false}
                data={options(CONDITIONS[group], "conditions")}
                value={condition.type}
                onChange={(v) => patch(condition.key, { type: v!, value: null, second: null })}
                style={{ flex: 1 }}
              />
              <ActionIcon
                variant="light"
                color="red"
                size={44}
                aria-label={t("common:actions.remove")}
                onClick={() => setConditions((all) => all.filter((c) => c.key !== condition.key))}
              >
                <Trash2 aria-hidden size={18} />
              </ActionIcon>
            </Group>
            <RuleValue draft={condition} group={group} known={vendors} onChange={(next) => patch(condition.key, next)} />
          </Stack>
        </Fieldset>
      ))}
      <Button
        type="button"
        variant="default"
        leftSection={<Plus aria-hidden size={16} />}
        onClick={() =>
          setConditions((all) => [...all, { key: nextKey.current++, type: CONDITIONS[group][0]!, value: null, second: null }])
        }
      >
        {t("addCondition")}
      </Button>
      <Fieldset legend={t("then")}>
        <Stack gap="xs">
          <Select
            label={t("action")}
            allowDeselect={false}
            data={options(ACTIONS[group], "actions")}
            value={action.type}
            onChange={(v) => setAction({ key: -1, type: v!, value: null, second: null })}
          />
          <RuleValue draft={action} group={group} known={vendors} onChange={(next) => setAction((a) => ({ ...a, ...next }))} />
        </Stack>
      </Fieldset>
    </FormModal>
  );
}
