import { Stack, Tabs } from "@mantine/core";
import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { PageHeader } from "./PageHeader";
import { Loading } from "./States";

/** A page whose sections are tabs kept in the address, so each one can be linked to. */
export function TabbedPage<T extends string>({
  title,
  tabs,
  label,
  render,
  param = "tab",
  keep = [],
  children,
}: {
  title: string;
  tabs: readonly T[];
  label: (tab: T) => string;
  render: (tab: T) => ReactNode;
  /** The address parameter that holds the tab. */
  param?: string;
  /** Other address parameters every tab shares. The rest (paging, filters) belong to one tab. */
  keep?: string[];
  /** Shown above the tabs. */
  children?: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((x) => x === params.get(param)) ?? tabs[0]!;
  const select = (value: string | null) => {
    const next = new URLSearchParams([...params].filter(([key]) => keep.includes(key)));
    next.set(param, value ?? tabs[0]!);
    setParams(next, { replace: true });
  };
  return (
    <Stack>
      <PageHeader title={title} />
      {children}
      <Tabs value={tab} onChange={select}>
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
