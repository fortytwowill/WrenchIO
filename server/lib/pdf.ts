/** PDF rendering shared by the reports: one font set, and the renderer reads nothing but its own fonts. */
import pdfmake from "pdfmake";
import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";

const fonts = `${new URL(".", import.meta.resolve("pdfmake/package.json")).pathname}fonts/Roboto`;
pdfmake.setFonts({
  Roboto: {
    normal: `${fonts}/Roboto-Regular.ttf`,
    bold: `${fonts}/Roboto-Medium.ttf`,
    italics: `${fonts}/Roboto-Italic.ttf`,
    bolditalics: `${fonts}/Roboto-MediumItalic.ttf`,
  },
});
// Images arrive as data URLs; the renderer may read nothing but its own fonts.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((path: string) => path.startsWith(fonts));

export const renderPdf = (definition: TDocumentDefinitions): Promise<Buffer> => pdfmake.createPdf(definition).getBuffer();

/** A table with a bold header row; the first column takes the spare width. */
export function table(header: string[], rows: TableCell[][]): Content {
  return {
    table: {
      headerRows: 1,
      widths: header.map((_, i) => (i === 0 ? "*" : "auto")),
      body: [header.map((text) => ({ text, bold: true })), ...rows],
    },
    layout: "lightHorizontalLines",
  };
}

/** `name: value` lines; empty values are left out. */
export function facts(pairs: [string, string | number | null | undefined][]): Content[] {
  return pairs
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([name, value]) => ({ text: [{ text: `${name}: `, bold: true }, String(value)], margin: [0, 0, 0, 4] }));
}
