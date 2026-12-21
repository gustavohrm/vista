import { rangeBounds, type TableSelection } from "./selection";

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
