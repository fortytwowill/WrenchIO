/**
 * Cells a spreadsheet could read as a formula: one of its signs first, plain or full width, also behind
 * white space. For Papa's `escapeFormulae`, whose `true` misses a cell that holds a line break.
 */
export const FORMULA_CELL = /^(?:[\t\r\n]|\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/;

/** Takes off the quote an export put before such a cell. */
export const unescapeCell = (cell: string): string => (cell.startsWith("'") && FORMULA_CELL.test(cell.slice(1)) ? cell.slice(1) : cell);
