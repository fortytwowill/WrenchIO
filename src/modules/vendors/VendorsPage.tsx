import { Button, Group, Stack } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "../../app/auth";
import { useSearch } from "../../api/hooks";
import { type Column, DataList, SearchBox, useListParams } from "../../components/DataList";
import { PageHeader } from "../../components/PageHeader";
import { PermissionEntity } from "../../models/owns/role";
import DirectorySwitch from "./DirectorySwitch";
import VendorForm from "./VendorForm";
import { textFilter, type VendorRow } from "./types";

export default function VendorsPage() {
  const { t } = useTranslation("vendors");
  const navigate = useNavigate();
  const { canCreate } = useAuth();
  const params = useListParams({ sort: "companyName", dir: "ASC" });
  const [adding, setAdding] = useState(false);

  const query = useSearch<VendorRow>("vendors", {
    filterFields: textFilter(params.q, ["companyName", "name", "email", "phone", "vendorType"]),
    pageNum: params.page,
    pageSize: 20,
    sortField: params.sort,
    direction: params.dir,
  });

  const columns: Column<VendorRow>[] = [
    { key: "companyName", label: t("companyName"), sort: "companyName", render: (v) => v.companyName },
    { key: "name", label: t("name"), sort: "name", render: (v) => v.name },
    { key: "email", label: t("email"), render: (v) => v.email || "—" },
    { key: "phone", label: t("phone"), render: (v) => v.phone || "—" },
    { key: "vendorType", label: t("vendorType"), render: (v) => v.vendorType || "—" },
  ];

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          canCreate(PermissionEntity.VENDORS_AND_CUSTOMERS) && (
            <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setAdding(true)}>
              {t("add")}
            </Button>
          )
        }
      />
      <Group>
        <DirectorySwitch current="vendors" />
      </Group>
      <SearchBox params={params} />
      <DataList columns={columns} query={query} params={params} onOpen={(v) => navigate(`/vendors/${v.id}`)} />
      {adding && <VendorForm onClose={() => setAdding(false)} onSaved={(v) => navigate(`/vendors/${v.id}`)} />}
    </Stack>
  );
}
