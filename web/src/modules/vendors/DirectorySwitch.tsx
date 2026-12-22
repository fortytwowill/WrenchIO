// Switches between the vendor and customer lists, which are separate routes.
import { SegmentedControl } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

export default function DirectorySwitch({ current }: { current: "vendors" | "customers" }) {
  const { t } = useTranslation("vendors");
  const navigate = useNavigate();
  return (
    <SegmentedControl
      aria-label={t("title")}
      value={`/${current}`}
      data={[
        { label: t("vendors"), value: "/vendors" },
        { label: t("customers"), value: "/customers" },
      ]}
      onChange={(to) => navigate(to)}
    />
  );
}
