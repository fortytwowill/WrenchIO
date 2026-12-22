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
import CustomerForm from "./CustomerForm";
import DirectorySwitch from "./DirectorySwitch";
import { textFilter, type CustomerRow } from "./types";

export default function CustomersPage() {
  const { t } = useTranslation("vendors");
  const navigate = useNavigate();
  const { canCreate } = useAuth();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const [adding, setAdding] = useState(false);

  const query = useSearch<CustomerRow>("customers", {
    filterFields: textFilter(params.q, ["name", "email", "phone", "customerType", "billingName"]),
    pageNum: params.page,
    pageSize: 20,
    sortField: params.sort,
    direction: params.dir,
  });

  const columns: Column<CustomerRow>[] = [
    { key: "name", label: t("name"), sort: "name", render: (c) => c.name },
    { key: "email", label: t("email"), render: (c) => c.email || "—" },
    { key: "phone", label: t("phone"), render: (c) => c.phone || "—" },
    { key: "customerType", label: t("customerType"), render: (c) => c.customerType || "—" },
  ];

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          canCreate(PermissionEntity.VENDORS_AND_CUSTOMERS) && (
            <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setAdding(true)}>
              {t("addCustomer")}
            </Button>
          )
        }
      />
      <Group>
        <DirectorySwitch current="customers" />
      </Group>
      <SearchBox params={params} />
      <DataList columns={columns} query={query} params={params} onOpen={(c) => navigate(`/customers/${c.id}`)} />
      {adding && <CustomerForm onClose={() => setAdding(false)} onSaved={(c) => navigate(`/customers/${c.id}`)} />}
    </Stack>
  );
}
