import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CustomFieldList } from "./CustomFields";

it.each(["DATE", "DATE_TIME"] as const)("a %s field shows a stored value that is no date as it is", (fieldType) => {
  const customField = { id: 1, label: "Installed", fieldType, entityType: "ASSET" as const, required: false, order: 0 };
  const shown = (value: string) =>
    renderToStaticMarkup(
      <MantineProvider>
        <CustomFieldList values={[{ customField, value }]} />
      </MantineProvider>,
    );
  expect(shown("last spring")).toContain("last spring");
  expect(shown("2030-05-06T12:00:00.000Z")).not.toContain("T12:00");
});
