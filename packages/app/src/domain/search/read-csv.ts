import Papa from "papaparse";

import { createTextLocator, type SearchField } from "./fields";
import { readTextFile, type SearchReader } from "./readers";

const QUOTE = '"';

interface HeaderCell {
  value: string;
  /** The offset of the value's first character, after an opening quote. */
  offset: number;
}

/**
 * A CSV file: its name, path, and content, and `header`, each cell of its first record. A header
 * cell is not replaceable, because a quoted cell's text lacks its quotes and escapes, so its offsets
 * differ from the file's; for the same reason a match in it opens at the cell's start.
 */
export const readCsv: SearchReader = (file) => readTextFile(file, headerFields);

function headerFields(text: string): SearchField[] {
  // Only the first record is parsed, for its delimiter, so a large file costs no more than a small one.
  const { delimiter } = Papa.parse<string[]>(text, { preview: 1 }).meta;
  const locate = createTextLocator(text);
  return readHeaderCells(text, delimiter)
    .filter((cell) => cell.value !== "")
    .map((cell) => ({ name: "header", text: cell.value, start: locate(cell.offset), isReplaceable: false }));
}

/**
 * Reads the first record's cells with their offsets, which Papa does not report. A quoted cell may
 * hold line breaks and doubled quotes; anything after its closing quote, which Papa reads as a
 * malformed cell, is left out of the value.
 */
function readHeaderCells(text: string, delimiter: string): HeaderCell[] {
  const cells: HeaderCell[] = [];
  let index = 0;
  for (;;) {
    const cell = text.startsWith(QUOTE, index) ? readQuoted(text, index + 1) : readUnquoted(text, index, delimiter);
    cells.push(cell.cell);
    index = skipToCellEnd(text, cell.end, delimiter);
    if (!text.startsWith(delimiter, index)) {
      return cells;
    }
    index += delimiter.length;
  }
}

function readQuoted(text: string, offset: number): { cell: HeaderCell; end: number } {
  let value = "";
  let index = offset;
  for (;;) {
    const quote = text.indexOf(QUOTE, index);
    if (quote === -1) {
      return { cell: { value: value + text.slice(index), offset }, end: text.length };
    }
    value += text.slice(index, quote);
    if (text[quote + 1] !== QUOTE) {
      return { cell: { value, offset }, end: quote + 1 };
    }
    value += QUOTE;
    index = quote + 2;
  }
}

function readUnquoted(text: string, offset: number, delimiter: string): { cell: HeaderCell; end: number } {
  const end = skipToCellEnd(text, offset, delimiter);
  return { cell: { value: text.slice(offset, end), offset }, end };
}

/** The offset of the next delimiter or line break from `index`, or the text's end. */
function skipToCellEnd(text: string, index: number, delimiter: string): number {
  let end = index;
  while (end < text.length && text[end] !== "\n" && text[end] !== "\r" && !text.startsWith(delimiter, end)) {
    end += 1;
  }
  return end;
}
