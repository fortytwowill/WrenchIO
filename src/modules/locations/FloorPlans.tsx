import { Button, Card, Group, Image, NumberInput, Stack, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { FilePicker, type UploadedFile } from "../../components/Files";
import { FormModal } from "../../components/FormModal";
import { Empty, Failed, Loading } from "../../components/States";
import { formatNumber } from "../../lib/format";

type FloorPlan = { id: number; name: string; area: number; image: { id: number; name: string; url: string } | null };

export function FloorPlans({ locationId, canCreate, canEdit }: { locationId: number; canCreate: boolean; canEdit: boolean }) {
  const { t } = useTranslation(["locations", "common"]);
  const query = useGet<FloorPlan[]>(`floor-plans/location/${locationId}`);
  const remove = useWrite((id: number) => api.del(`floor-plans/${id}`), "floor-plans");
  const [adding, setAdding] = useState(false);

  return (
    <Stack>
      {canCreate && (
        <Group>
          <Button variant="default" onClick={() => setAdding(true)}>
            {t("floorPlans.add")}
          </Button>
        </Group>
      )}
      {query.isError && !query.data ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Loading rows={2} />
      ) : query.data.length === 0 ? (
        <Empty message={t("floorPlans.empty")} />
      ) : (
        query.data.map((plan) => (
          <Card key={plan.id} padding="sm">
            <Stack gap="xs">
              <Group justify="space-between">
                <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                  {plan.name}
                </Text>
                {canEdit && <ConfirmButton onConfirm={() => remove.mutateAsync(plan.id)} />}
              </Group>
              {plan.area > 0 && (
                <Text size="sm" c="dimmed">
                  {t("floorPlans.areaValue", { area: formatNumber(plan.area) })}
                </Text>
              )}
              {plan.image && (
                <a href={plan.image.url} target="_blank" rel="noreferrer">
                  <Image src={plan.image.url} alt={plan.name} mah={480} fit="contain" />
                </a>
              )}
            </Stack>
          </Card>
        ))
      )}
      {adding && <AddModal locationId={locationId} onClose={() => setAdding(false)} />}
    </Stack>
  );
}

function AddModal({ locationId, onClose }: { locationId: number; onClose: () => void }) {
  const { t } = useTranslation(["locations", "common"]);
  const [name, setName] = useState("");
  const [area, setArea] = useState<number | string>("");
  const [image, setImage] = useState<UploadedFile[]>([]);
  const add = useWrite((body: object) => api.post("floor-plans", body), "floor-plans");
  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("floorPlans.add")}
      onSubmit={() =>
        add.mutateAsync({
          name,
          area: Math.round(Number(area)),
          image: image[0] ? { id: image[0].id } : null,
          location: { id: locationId },
        })
      }
    >
      <TextInput label={t("fields.name")} required maxLength={255} value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <NumberInput label={t("floorPlans.area")} min={0} allowDecimal={false} value={area} onChange={setArea} />
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t("fields.image")}
        </Text>
        <FilePicker type="IMAGE" value={image} onChange={(files) => setImage(files.slice(-1))} />
      </Stack>
    </FormModal>
  );
}
