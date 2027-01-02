import Papa from "papaparse";

/** A CSV file as the table edits it: its records, and how to write them back unchanged. */
export interface CsvDocument {
  /** The records, the first one being the header. Never empty: an empty file is one empty cell. */
  rows: string[][];
  /** The record separator the file uses, which is written back. */
  newline: string;
  /** The field separator the file was read with, such as `;` or a tab, which is written back. */
  delimiter: string;
  /** Whether the file ends with a line break, which is kept when the table rewrites it. */
  hasTrailingNewline: boolean;
}

/**
 * Reads CSV text into records. A line break at the end of the file ends the last record; it does not
 * start an empty one, so a table shows no phantom row for it.
 *
 * @param content - The file's text.
 * @returns The records, the line break to write them with, and whether the file ends with one.
 */
export function parseCsv(content: string): CsvDocument {
  const result = Papa.parse<string[]>(content, { skipEmptyLines: false });
  const rows = result.data.filter((row) => Array.isArray(row));
  const hasTrailingNewline = /\r?\n$|\r$/.test(content);
  const last = rows.at(-1);
  if (hasTrailingNewline && last?.length === 1 && last[0] === "") {
    rows.pop();
  }
  // Papa writes CRLF by default. Writing back the record separator it detected, which ignores line
  // breaks inside quoted cells, stops one cell edit from rewriting every line.
  return {
    rows: rows.length === 0 ? [[""]] : rows,
    newline: result.meta.linebreak,
    delimiter: result.meta.delimiter,
    hasTrailingNewline,
  };
}

/**
 * Writes records back as CSV text, with the file's line break, and its final line break if it had one.
 *
 * @param rows - The records, the header first.
 * @param document - The parsed file whose line breaks to keep.
 * @returns The CSV text.
 */
export function serializeCsv(rows: readonly (readonly string[])[], document: Omit<CsvDocument, "rows">): string {
  const options = { newline: document.newline, delimiter: document.delimiter };
  const last = rows.at(-1);
  if (!document.hasTrailingNewline && rows.length > 1 && last?.length === 1 && last[0] === "") {
    // An empty last record would be written as nothing, and the line break before it would read back
    // as the file's final one, losing the record. A quoted empty field keeps it.
    return Papa.unparse(rows.slice(0, -1) as string[][], options) + document.newline + '""';
  }
  const text = Papa.unparse(rows as string[][], options);
  return document.hasTrailingNewline ? text + document.newline : text;
}

/**
 * The most cells the table shows. The grid draws only the cells in view, so what grows with the file
 * is reading and parsing it: opening a file of short values took 203 ms at 100,000 cells, 242 ms at
 * 250,000, 482 ms at 500,000, and 628 ms at 1,000,000, from the click to its first rows drawn, and
 * scrolled at 60 fps at every size (measured 2026-12-21 with the table operations, the web build in
 * Chromium on an 8-core desktop, `pnpm --filter=@vista/web measure`). Past this a file opens in the raw
 * view instead; see the workspaces spec.
 */
export const MAX_TABLE_CELLS = 1_000_000;

/** The last text `fitsTable` answered for. One edit asks about the same text several times. */
let lastChecked = { content: "", fits: true };

/**
 * Whether the table can show a file: whether it has at most `MAX_TABLE_CELLS` cells, counted as the
 * widest record's fields times the records, since the table gives every row the widest record's
 * columns. It parses record by record and stops once past the limit, so a large file costs no more
 * than one at the limit.
 *
 * @param content - The file's text.
 * @returns Whether the table can show it.
 */
export function fitsTable(content: string): boolean {
  if (content !== lastChecked.content) {
    lastChecked = { content, fits: hasTableSize(content) };
  }
  return lastChecked.fits;
}

function hasTableSize(content: string): boolean {
  // A final line break ends the last record rather than starting one, as in `parseCsv`.
  const text = content.replace(/(\r\n|\r|\n)$/, "");
  let records = 0;
  let width = 1;
  let fits = true;
  Papa.parse<string[]>(text, {
    step: (row, parser) => {
      records += 1;
      width = Math.max(width, row.data.length);
      if (records * width > MAX_TABLE_CELLS) {
        fits = false;
        parser.abort();
      }
    },
  });
  return fits;
}
