import Papa from "papaparse";

import { columnCountOf, selectedCells, writeCells, type TableRows } from "./edits";
import { isSingleCell, rangeBounds, type TableSelection } from "./selection";

/** What the table puts on the clipboard: tab-separated text, and an HTML table beside it. */
export interface CopiedCells {
  text: string;
  html: string;
}

/** What the clipboard holds for a paste: its text, and its HTML when there is any. */
export interface ClipboardContent {
  text: string;
  html?: string;
}

/** A value Excel and Sheets would misread unquoted in tab-separated text. */
const NEEDS_QUOTES = /[\t\n\r"]/;
const LINE_BREAK = /\r\n|\r|\n/;

function quoteTsv(value: string): string {
  return NEEDS_QUOTES.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** The values of the selection's first range, row by row. */
function firstRangeValues(rows: TableRows, selection: TableSelection): string[][] {
  const range = selection.ranges[0];
  if (!range) {
    return [];
  }
  const { top, left, bottom, right } = rangeBounds(range);
  const values: string[][] = [];
  for (let row = top; row <= bottom; row++) {
    const record = rows[row] ?? [];
    values.push(Array.from({ length: right - left + 1 }, (_, offset) => record[left + offset] ?? ""));
  }
  return values;
}

/**
 * The selection as the clipboard takes it: tab-separated text, rows on lines, with a value that
 * holds a tab, a line break, or a quote quoted as Excel writes it, and an HTML table. A selection of
 * several ranges copies the first.
 */
export function copySelection(rows: TableRows, selection: TableSelection): CopiedCells {
  const values = firstRangeValues(rows, selection);
  const text = values.map((row) => row.map(quoteTsv).join("\t")).join("\n");
  const html = `<table>${values
    .map(
      (row) =>
        `<tr>${row.map((value) => `<td>${escapeHtml(value).split(LINE_BREAK).join("<br>")}</td>`).join("")}</tr>`,
    )
    .join("")}</table>`;
  return { text, html };
}

/** The cells of the first HTML table in `html`, or null when it holds none. */
function parseHtmlTable(html: string): string[][] | null {
  if (typeof DOMParser === "undefined") {
    return null;
  }
  const table = new DOMParser().parseFromString(html, "text/html").querySelector("table");
  if (!table) {
    return null;
  }
  return [...table.rows].map((row) =>
    [...row.cells].map((cell) => {
      for (const lineBreak of cell.querySelectorAll("br")) {
        lineBreak.replaceWith("\n");
      }
      return (cell.textContent ?? "").trim();
    }),
  );
}

/**
 * Reads the clipboard as cells: an HTML table when it holds one, as tables in other apps copy,
 * else tab-separated text. Text with no tab and no line break is one value, taken as it is. A final
 * line break, which Excel adds after the last row, ends that row rather than adding an empty one.
 *
 * @returns The values, row by row; none for empty text.
 */
export function parseClipboard(content: ClipboardContent): string[][] {
  const fromHtml = content.html ? parseHtmlTable(content.html) : null;
  if (fromHtml && fromHtml.length > 0) {
    return fromHtml;
  }
  const { text } = content;
  if (text === "") {
    return [];
  }
  if (!text.includes("\t") && !LINE_BREAK.test(text)) {
    return [[text]];
  }
  const result = Papa.parse<string[]>(text.replace(/(\r\n|\r|\n)$/, ""), { delimiter: "\t" });
  return result.data.filter((row) => Array.isArray(row));
}

/**
 * Pastes values into the table. A single value onto a selection of several cells goes into every
 * selected cell. Otherwise the values are written from the active cell right and down, adding rows
 * and columns where they reach past the table, every row padded to the new width, and what was
 * written becomes the selection.
 *
 * @returns The new records and selection; the same ones when there is nothing to paste.
 */
export function pasteValues(
  rows: TableRows,
  selection: TableSelection,
  values: readonly (readonly string[])[],
): { rows: TableRows; selection: TableSelection } {
  const width = columnCountOf(values);
  const first = values[0];
  if (!first) {
    return { rows, selection };
  }
  if (values.length === 1 && width === 1 && !isSingleCell(selection)) {
    const value = first[0] ?? "";
    const writes = (function* () {
      for (const cell of selectedCells(selection)) {
        yield { ...cell, value };
      }
    })();
    return { rows: writeCells(rows, writes), selection };
  }
  const { active } = selection;
  const tableWidth = Math.max(columnCountOf(rows), active.column + width);
  const next = rows.map((row) => (row.length < tableWidth ? [...row, ...emptyCells(tableWidth - row.length)] : row));
  while (next.length < active.row + values.length) {
    next.push(emptyCells(tableWidth));
  }
  values.forEach((pasted, offset) => {
    const record = [...next[active.row + offset]!];
    for (let column = 0; column < width; column++) {
      record[active.column + column] = pasted[column] ?? "";
    }
    next[active.row + offset] = record;
  });
  return {
    rows: next,
    selection: {
      active,
      ranges: [{ anchor: active, focus: { row: active.row + values.length - 1, column: active.column + width - 1 } }],
    },
  };
}

function emptyCells(count: number): string[] {
  return Array.from({ length: count }, () => "");
}
