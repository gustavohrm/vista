import { decimalPlacesOf, parseTableNumber } from "./numbers";
import { rangeBounds, type CellBounds, type TableSelection } from "./selection";

/** The table's records, the header first. An edit returns new records and shares the ones it left alone. */
export type TableRows = readonly (readonly string[])[];

/** The table's width: the widest record's fields, and one at least, since every row takes that many columns. */
export function columnCountOf(rows: TableRows): number {
  let width = 1;
  for (const row of rows) {
    width = Math.max(width, row.length);
  }
  return width;
}

/** A value written into one cell. */
export interface CellWrite {
  row: number;
  column: number;
  value: string;
}

/**
 * Writes values into cells, padding a short record to reach a cell. Records outside `writes` are
 * kept as they were, the same arrays.
 *
 * @returns The new records, or `rows` itself when no value changes.
 */
export function writeCells(rows: TableRows, writes: Iterable<CellWrite>): TableRows {
  let next: string[][] | null = null;
  const copied = new Set<number>();
  for (const { row, column, value } of writes) {
    const record = (next ?? rows)[row];
    if (!record || (record[column] ?? "") === value) {
      continue;
    }
    next ??= rows.slice() as string[][];
    if (!copied.has(row)) {
      next[row] = [...record];
      copied.add(row);
    }
    const target = next[row]!;
    while (target.length <= column) {
      target.push("");
    }
    target[column] = value;
  }
  return next ?? rows;
}

export function setCell(rows: TableRows, write: CellWrite): TableRows {
  return writeCells(rows, [write]);
}

/**
 * Every cell of every range of the selection, once each, in reading order per range.
 *
 * @param selection - The selection to walk.
 * @yields Each selected cell's position.
 */
export function* selectedCells(selection: TableSelection): Generator<{ row: number; column: number }> {
  // One range can't repeat a cell, and a select all of a large table would fill the set for nothing.
  const seen = selection.ranges.length > 1 ? new Set<string>() : null;
  for (const range of selection.ranges) {
    const { top, left, bottom, right } = rangeBounds(range);
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        if (!seen) {
          yield { row, column };
          continue;
        }
        const key = `${row},${column}`;
        if (!seen.has(key)) {
          seen.add(key);
          yield { row, column };
        }
      }
    }
  }
}

/** Empties every selected cell, as `Delete` does. */
export function clearCells(rows: TableRows, selection: TableSelection): TableRows {
  return writeCells(
    rows,
    (function* () {
      for (const cell of selectedCells(selection)) {
        yield { ...cell, value: "" };
      }
    })(),
  );
}

/** Adds an empty record after the last one, as wide as the table. */
export function addRow(rows: TableRows): TableRows {
  return [...rows, Array.from({ length: columnCountOf(rows) }, () => "")];
}

/** Adds an empty column after the last one, padding every record to the new width. */
export function addColumn(rows: TableRows): TableRows {
  const width = columnCountOf(rows) + 1;
  return rows.map((row) => [...row, ...Array.from({ length: width - row.length }, () => "")]);
}

/**
 * Moves a record below the header to another place below it. The header stays first.
 *
 * @param move - The record's index, and the index it ends at, both counting the header; a target
 *   above the first row is the first row.
 * @returns The new records, or `rows` itself when nothing moves.
 */
export function moveRow(rows: TableRows, move: { from: number; to: number }): TableRows {
  const to = Math.min(Math.max(move.to, 1), rows.length - 1);
  const moved = rows[move.from];
  if (move.from < 1 || !moved || to === move.from) {
    return rows;
  }
  const next = rows.filter((_, index) => index !== move.from);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Where each row or column went in an edit that moves them: the index each one had before maps to
 * the index it has after, or to -1 when it was deleted. What the table keeps about its rows and
 * columns, such as their alignment, follows them through it.
 */
export type LineMap = readonly number[];

/** How an edit moved the table's rows and columns; an axis left out kept every line in place. */
export interface LineMaps {
  rows?: LineMap;
  columns?: LineMap;
}

/** An edit that changes which rows or columns there are, or their order. */
export interface StructuralEdit {
  rows: TableRows;
  lines: LineMaps;
}

/**
 * The map back from after an edit to before it.
 *
 * @param map - The edit's map.
 * @param length - How many lines there are after the edit.
 * @returns For each line after the edit, the line it was, or -1 for one the edit inserted.
 */
export function invertLineMap(map: LineMap, length: number): number[] {
  const inverse = Array.from({ length }, () => -1);
  map.forEach((to, from) => {
    if (to >= 0 && to < length) {
      inverse[to] = from;
    }
  });
  return inverse;
}

/** The map of a new order, given as the old index of each line in its new place. */
function mapOfOrder(order: readonly number[]): number[] {
  const map = Array.from({ length: order.length }, () => -1);
  order.forEach((from, to) => {
    map[from] = to;
  });
  return map;
}

/** The map of lines kept in order with some removed: each kept one takes the next place. */
function mapOfKept(length: number, isRemoved: (index: number) => boolean): number[] {
  let next = 0;
  return Array.from({ length }, (_, index) => (isRemoved(index) ? -1 : next++));
}

function emptyRecord(width: number): string[] {
  return Array.from({ length: width }, () => "");
}

/** Pads a record with empty fields to `width`, so a column's index means the same in every record. */
function padded(record: readonly string[], width: number): string[] {
  return record.length >= width ? [...record] : [...record, ...emptyRecord(width - record.length)];
}

/**
 * Inserts empty rows, as wide as the table, so the first takes the index `at`. The header stays
 * first: an index above the first row is the first row.
 */
export function insertRows(rows: TableRows, insertion: { at: number; count: number }): StructuralEdit {
  const at = Math.min(Math.max(insertion.at, 1), rows.length);
  const width = columnCountOf(rows);
  const added = Array.from({ length: insertion.count }, () => emptyRecord(width));
  return {
    rows: [...rows.slice(0, at), ...added, ...rows.slice(at)],
    lines: { rows: rows.map((_, index) => (index < at ? index : index + insertion.count)) },
  };
}

/** Deletes the rows at `indexes`; the header, row 0, is the column names and is never deleted. */
export function deleteRows(rows: TableRows, indexes: Iterable<number>): StructuralEdit {
  const removed = new Set([...indexes].filter((index) => index >= 1 && index < rows.length));
  return {
    rows: rows.filter((_, index) => !removed.has(index)),
    lines: { rows: mapOfKept(rows.length, (index) => removed.has(index)) },
  };
}

/** Inserts empty columns in every record, so the first takes the index `at`. */
export function insertColumns(rows: TableRows, insertion: { at: number; count: number }): StructuralEdit {
  const width = columnCountOf(rows);
  const at = Math.min(Math.max(insertion.at, 0), width);
  const added = emptyRecord(insertion.count);
  return {
    rows: rows.map((record) => {
      const full = padded(record, width);
      return [...full.slice(0, at), ...added, ...full.slice(at)];
    }),
    lines: { columns: Array.from({ length: width }, (_, index) => (index < at ? index : index + insertion.count)) },
  };
}

/** Deletes the columns at `indexes` from every record. */
export function deleteColumns(rows: TableRows, indexes: Iterable<number>): StructuralEdit {
  const width = columnCountOf(rows);
  const removed = new Set([...indexes].filter((index) => index >= 0 && index < width));
  return {
    rows: rows.map((record) => record.filter((_, index) => !removed.has(index))),
    lines: { columns: mapOfKept(width, (index) => removed.has(index)) },
  };
}

/** The new order of `length` lines with `moved` taken out and put back together from index `to`. */
function blockOrder(options: { length: number; moved: readonly number[]; to: number; first: number }): number[] {
  const { length, moved, first } = options;
  const isMoved = new Set(moved);
  const rest: number[] = [];
  for (let index = first; index < length; index++) {
    if (!isMoved.has(index)) {
      rest.push(index);
    }
  }
  const to = Math.min(Math.max(options.to, first), length - moved.length);
  const head = Array.from({ length: first }, (_, index) => index);
  const offset = to - first;
  return [...head, ...rest.slice(0, offset), ...moved, ...rest.slice(offset)];
}

function isIdentity(order: readonly number[]): boolean {
  return order.every((from, to) => from === to);
}

function validLines(indexes: Iterable<number>, range: { first: number; length: number }): number[] {
  return [...new Set(indexes)].filter((index) => index >= range.first && index < range.length).sort((a, b) => a - b);
}

/**
 * Moves rows below the header together, in their order, so the first lands at `to`. The header
 * stays first, and the block stays inside the table.
 *
 * @returns The new records, or `rows` itself, with an empty map, when nothing moves.
 */
export function moveRows(rows: TableRows, move: { indexes: Iterable<number>; to: number }): StructuralEdit {
  const moved = validLines(move.indexes, { first: 1, length: rows.length });
  if (moved.length === 0) {
    return { rows, lines: {} };
  }
  const order = blockOrder({ length: rows.length, moved, to: move.to, first: 1 });
  if (isIdentity(order)) {
    return { rows, lines: {} };
  }
  return { rows: order.map((from) => rows[from]!), lines: { rows: mapOfOrder(order) } };
}

/**
 * Moves columns together, in their order, so the first lands at `to`, rewriting the order of the
 * fields in every record, header included.
 *
 * @returns The new records, or `rows` itself, with an empty map, when nothing moves.
 */
export function moveColumns(rows: TableRows, move: { indexes: Iterable<number>; to: number }): StructuralEdit {
  const width = columnCountOf(rows);
  const moved = validLines(move.indexes, { first: 0, length: width });
  if (moved.length === 0) {
    return { rows, lines: {} };
  }
  const order = blockOrder({ length: width, moved, to: move.to, first: 0 });
  if (isIdentity(order)) {
    return { rows, lines: {} };
  }
  return {
    rows: rows.map((record) => {
      const full = padded(record, width);
      return order.map((from) => full[from]!);
    }),
    lines: { columns: mapOfOrder(order) },
  };
}

/** The order Sort A to Z or Sort Z to A gives. */
export type SortDirection = "ascending" | "descending";

/** A row's sort key: empty, a number, or text, by the number rule. */
type SortKey = { kind: 0; value: number } | { kind: 1; value: string } | { kind: 2 };

/**
 * Sorts the rows below the header by one column's values, as Sort A to Z and Sort Z to A do. The sort
 * is stable; numbers compare as numbers and come before text from A to Z, other values compare with
 * `compareText`, and empty cells come last in both directions.
 *
 * @param options - The column, the direction, how to compare text, such as the interface language's
 *   collator ignoring case, and whether `,` starts a decimal part.
 */
export function sortRows(
  rows: TableRows,
  options: {
    column: number;
    direction: SortDirection;
    compareText: (a: string, b: string) => number;
    decimalComma: boolean;
  },
): StructuralEdit {
  const { column, direction, compareText } = options;
  const reading = { decimalComma: options.decimalComma };
  const sign = direction === "ascending" ? 1 : -1;
  const keys: SortKey[] = rows.map((record) => {
    const value = record[column] ?? "";
    if (value.trim() === "") {
      return { kind: 2 };
    }
    const number = parseTableNumber(value, reading);
    return number === null ? { kind: 1, value } : { kind: 0, value: number };
  });
  const compare = (a: number, b: number): number => {
    const left = keys[a]!;
    const right = keys[b]!;
    if (left.kind === 2 || right.kind === 2) {
      return left.kind === right.kind ? 0 : left.kind === 2 ? 1 : -1;
    }
    if (left.kind !== right.kind) {
      return sign * (left.kind - right.kind);
    }
    if (left.kind === 0 && right.kind === 0) {
      return sign * (left.value - right.value);
    }
    return sign * compareText(left.value as string, right.value as string);
  };
  const body = Array.from({ length: Math.max(rows.length - 1, 0) }, (_, index) => index + 1).sort(compare);
  const order = [0, ...body];
  if (isIdentity(order)) {
    return { rows, lines: {} };
  }
  return { rows: order.map((from) => rows[from]!), lines: { rows: mapOfOrder(order) } };
}

/**
 * The values a line of the fill handle's source continues into: its numbers' step when it holds two
 * or more numbers that grow by the same step, its values repeated otherwise.
 */
function seriesOf(values: readonly string[], options: { count: number; canStep: boolean; decimalComma: boolean }) {
  const numbers = values.map((value) => parseTableNumber(value, options));
  const places = Math.max(...values.map(decimalPlacesOf));
  const round = (value: number) => Number(value.toFixed(places));
  const step =
    numbers.length >= 2 && numbers.every((number) => number !== null) ? round(numbers[1]! - numbers[0]!) : null;
  const hasOneStep =
    options.canStep &&
    step !== null &&
    numbers.every((number, index) => index === 0 || round(number! - numbers[index - 1]!) === step);
  const usesComma = values.some((value) => value.includes(","));
  return Array.from({ length: options.count }, (_, index) => {
    if (!hasOneStep) {
      return values[index % values.length]!;
    }
    const text = round(numbers.at(-1)! + step * (index + 1)).toFixed(places);
    return usesComma ? text.replace(".", ",") : text;
  });
}

/**
 * Fills the cells the fill handle was dragged over, down or right of the selection, as in Excel:
 * each column filled down, or each row filled right, repeats its values, or continues their step
 * when the selection is one column or row of two or more numbers that grow by the same step.
 *
 * @param fill - The selection's bounds, the bounds it was dragged to, which share its top-left
 *   corner and reach further down or right, and whether `,` starts a decimal part.
 * @returns The new records, or `rows` itself when the fill writes nothing new.
 */
export function fillCells(rows: TableRows, fill: TableFill): TableRows {
  return writeCells(rows, fillWrites(rows, fill));
}

/** A drag of the fill handle: the selection's bounds, those it reached, and how decimals are written. */
export interface TableFill {
  source: CellBounds;
  target: CellBounds;
  decimalComma: boolean;
}

/** The values a fill writes, as {@link fillCells} describes, for a caller that places them itself. */
export function fillWrites(rows: TableRows, fill: TableFill): CellWrite[] {
  const { source, target, decimalComma } = fill;
  const writes: CellWrite[] = [];
  if (target.bottom > source.bottom) {
    const count = target.bottom - source.bottom;
    for (let column = source.left; column <= source.right; column++) {
      const values = [];
      for (let row = source.top; row <= source.bottom; row++) {
        values.push(rows[row]?.[column] ?? "");
      }
      seriesOf(values, { count, canStep: source.left === source.right, decimalComma }).forEach((value, index) =>
        writes.push({ row: source.bottom + 1 + index, column, value }),
      );
    }
  } else if (target.right > source.right) {
    const count = target.right - source.right;
    for (let row = source.top; row <= source.bottom; row++) {
      const values = rows[row]?.slice(source.left, source.right + 1) ?? [];
      const full = padded(values, source.right - source.left + 1);
      seriesOf(full, { count, canStep: source.top === source.bottom, decimalComma }).forEach((value, index) =>
        writes.push({ row, column: source.right + 1 + index, value }),
      );
    }
  }
  return writes;
}
