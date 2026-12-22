import { Stack, Tabs } from "@mantine/core";
import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { PageHeader } from "../../components/PageHeader";
import { Loading } from "../../components/States";

/** A page whose sections are tabs kept in ?tab=, so each one can be linked to. */
export function TabbedPage<T extends string>({
  title,
  tabs,
  label,
  render,
}: {
  title: string;
  tabs: readonly T[];
  label: (tab: T) => string;
  render: (tab: T) => ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((x) => x === params.get("tab")) ?? tabs[0]!;
  return (
    <Stack>
      <PageHeader title={title} />
      {/* A new tab starts without the previous one's paging and filters. */}
      <Tabs value={tab} onChange={(v) => setParams({ tab: v ?? tabs[0]! }, { replace: true })}>
        <Tabs.List style={{ flexWrap: "wrap" }}>
          {tabs.map((x) => (
            <Tabs.Tab key={x} value={x} mih={44}>
              {label(x)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      <Suspense fallback={<Loading />}>{render(tab)}</Suspense>
    </Stack>
  );
}
