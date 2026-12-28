import Papa from "papaparse";

/**
 * Cells a spreadsheet could read as a formula: one of its signs first, plain or full width, also behind
 * white space. For Papa's `escapeFormulae`, whose `true` misses a cell that holds a line break.
 */
const FORMULA_CELL = /^(?:[\t\r\n]|\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/;

/**
 * The same signs after a separator inside a cell. A spreadsheet set to another list separator than the file's
 * splits the cell there, quoted or not. Quotes already in that place are counted, so each can be told from ours.
 */
const INNER_FORMULA = /([;,\t\r\n][^\S\t\r\n]*)('*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/g;
const INNER_QUOTE = /([;,\t\r\n][^\S\t\r\n]*)'('*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/g;

/** Rows as CSV that runs nothing when a spreadsheet opens it. `unescapeCell` reads the cells back. */
export const toCsv = (rows: unknown[][], delimiter = ","): string =>
  Papa.unparse(
    rows.map((row) => row.map((cell) => (typeof cell === "string" ? cell.replace(INNER_FORMULA, "$1'$2") : cell))),
    { delimiter, escapeFormulae: FORMULA_CELL },
  );

/** Takes off the quotes an export put before such text. */
export const unescapeCell = (cell: string): string =>
  (cell.startsWith("'") && FORMULA_CELL.test(cell.slice(1)) ? cell.slice(1) : cell).replace(INNER_QUOTE, "$1$2");
