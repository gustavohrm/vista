import { selectedCells, type LineMap, type LineMaps, type TableRows } from "./edits";
import { parseTableNumber, type NumberReading } from "./numbers";
import { rangeBounds, type CellPosition, type TableBounds, type TableSelection } from "./selection";

/** How a cell's value sits in it. */
export type Alignment = "left" | "center" | "right";

export const ALIGNMENTS: readonly Alignment[] = ["left", "center", "right"];

/** A column is this wide until it is resized, in pixels. */
export const DEFAULT_COLUMN_WIDTH_PX = 120;
/** The narrowest and widest a column can be, in pixels. */
export const MIN_COLUMN_WIDTH_PX = 40;
export const MAX_COLUMN_WIDTH_PX = 2000;
/** The widest double-clicking a column's edge fits it to, in pixels. */
export const MAX_FITTED_WIDTH_PX = 600;

/** What the table keeps about one column; a field left out is the default. */
export interface ColumnLook {
  width?: number;
  align?: Alignment;
  wrap?: boolean;
}

/**
 * How the table looks, which is never written into the file: its columns' widths, alignment, and
 * wrapping, its rows' alignment, and its cells' own alignment, keyed `row,column`. Rows count the
 * header as 0, as the file holds them. Only what differs from the defaults is held.
 */
export interface TableLook {
  columns: ReadonlyMap<number, ColumnLook>;
  rows: ReadonlyMap<number, Alignment>;
  cells: ReadonlyMap<string, Alignment>;
}

export const EMPTY_LOOK: TableLook = { columns: new Map(), rows: new Map(), cells: new Map() };

const cellKeyOf = (cell: CellPosition) => `${cell.row},${cell.column}`;

function parseCellKey(key: string): CellPosition {
  const [row, column] = key.split(",").map(Number);
  return { row: row!, column: column! };
}

export function isLookEmpty(look: TableLook): boolean {
  return look.columns.size === 0 && look.rows.size === 0 && look.cells.size === 0;
}

/**
 * A cell's alignment: its own, else its row's, else its column's, else automatic, which is right for
 * a number and left for anything else.
 */
export function cellAlignment(
  look: TableLook,
  options: { cell: CellPosition; value: string; reading: NumberReading },
): Alignment {
  const { cell } = options;
  return (
    look.cells.get(cellKeyOf(cell)) ??
    look.rows.get(cell.row) ??
    look.columns.get(cell.column)?.align ??
    (parseTableNumber(options.value, options.reading) === null ? "left" : "right")
  );
}

/** The alignment every selected cell shows, or null when they differ. */
export function selectionAlignment(
  look: TableLook,
  options: { rows: TableRows; selection: TableSelection; reading: NumberReading },
): Alignment | null {
  let shared: Alignment | null = null;
  for (const cell of selectedCells(options.selection)) {
    const value = options.rows[cell.row]?.[cell.column] ?? "";
    const align = cellAlignment(look, { cell, value, reading: options.reading });
    if (shared !== null && align !== shared) {
      return null;
    }
    shared = align;
  }
  return shared;
}

/** A column's look with `changes` applied, or undefined when nothing differs from the defaults. */
function columnWith(current: ColumnLook | undefined, changes: ColumnLook): ColumnLook | undefined {
  const next: ColumnLook = { ...current, ...changes };
  const kept: ColumnLook = {};
  if (next.width !== undefined && next.width !== DEFAULT_COLUMN_WIDTH_PX) {
    kept.width = next.width;
  }
  if (next.align !== undefined) {
    kept.align = next.align;
  }
  if (next.wrap) {
    kept.wrap = true;
  }
  return Object.keys(kept).length === 0 ? undefined : kept;
}

function withColumn(columns: ReadonlyMap<number, ColumnLook>, column: number, changes: ColumnLook) {
  const next = new Map(columns);
  const look = columnWith(columns.get(column), changes);
  if (look) {
    next.set(column, look);
  } else {
    next.delete(column);
  }
  return next;
}

/**
 * Aligns the selection. Whole columns, header included, get the column's alignment and whole rows
 * the row's, each clearing the cells' own alignment inside them, so what was just chosen shows; where
 * an aligned row crosses a column, its cell there gets its own. Any other range gets its cells' own.
 */
export function setAlignment(
  look: TableLook,
  options: { selection: TableSelection; bounds: TableBounds; align: Alignment },
): TableLook {
  const { bounds, align } = options;
  let columns = look.columns;
  const rows = new Map(look.rows);
  const cells = new Map(look.cells);
  const clearCells = (isInside: (cell: CellPosition) => boolean) => {
    for (const key of cells.keys()) {
      if (isInside(parseCellKey(key))) {
        cells.delete(key);
      }
    }
  };
  for (const range of options.selection.ranges) {
    const { top, left, bottom, right } = rangeBounds(range);
    if (top === 0 && bottom >= bounds.rowCount - 1) {
      for (let column = left; column <= right; column++) {
        columns = withColumn(columns, column, { align });
      }
      clearCells((cell) => cell.column >= left && cell.column <= right);
      if (left === 0 && right >= bounds.columnCount - 1) {
        rows.clear();
      }
      // A row's own alignment wins over its column's, so its cells here take the new one themselves.
      for (const row of rows.keys()) {
        for (let column = left; column <= right; column++) {
          cells.set(cellKeyOf({ row, column }), align);
        }
      }
    } else if (left === 0 && right >= bounds.columnCount - 1) {
      for (let row = top; row <= bottom; row++) {
        rows.set(row, align);
      }
      clearCells((cell) => cell.row >= top && cell.row <= bottom);
    } else {
      for (let row = top; row <= bottom; row++) {
        for (let column = left; column <= right; column++) {
          cells.set(cellKeyOf({ row, column }), align);
        }
      }
    }
  }
  return { columns, rows, cells };
}

export function columnWidthOf(look: TableLook, column: number): number {
  return look.columns.get(column)?.width ?? DEFAULT_COLUMN_WIDTH_PX;
}

/** Sets a column's width, rounded and kept from 40 to 2,000 pixels. */
export function setColumnWidth(look: TableLook, options: { column: number; width: number }): TableLook {
  const width = Math.min(Math.max(Math.round(options.width), MIN_COLUMN_WIDTH_PX), MAX_COLUMN_WIDTH_PX);
  return { ...look, columns: withColumn(look.columns, options.column, { width }) };
}

export function isColumnWrapped(look: TableLook, column: number): boolean {
  return look.columns.get(column)?.wrap === true;
}

/** Wraps, or stops wrapping, the given columns. */
export function setWrap(look: TableLook, options: { columns: Iterable<number>; wrap: boolean }): TableLook {
  let columns = look.columns;
  for (const column of options.columns) {
    columns = withColumn(columns, column, { wrap: options.wrap });
  }
  return { ...look, columns };
}

function remapKeys<Value>(map: ReadonlyMap<number, Value>, lines: LineMap | undefined): ReadonlyMap<number, Value> {
  if (!lines) {
    return map;
  }
  const next = new Map<number, Value>();
  for (const [index, value] of map) {
    // A line past the map's end was beyond the table's records, so nothing moved it.
    const to = index < lines.length ? lines[index]! : index;
    if (to >= 0) {
      next.set(to, value);
    }
  }
  return next;
}

/** Moves what the table keeps with its rows and columns through an edit that moved them. */
export function remapLook(look: TableLook, lines: LineMaps): TableLook {
  if (!lines.rows && !lines.columns) {
    return look;
  }
  const cells = new Map<string, Alignment>();
  for (const [key, align] of look.cells) {
    const { row, column } = parseCellKey(key);
    const toRow = lines.rows && row < lines.rows.length ? lines.rows[row]! : row;
    const toColumn = lines.columns && column < lines.columns.length ? lines.columns[column]! : column;
    if (toRow >= 0 && toColumn >= 0) {
      cells.set(cellKeyOf({ row: toRow, column: toColumn }), align);
    }
  }
  return { columns: remapKeys(look.columns, lines.columns), rows: remapKeys(look.rows, lines.rows), cells };
}

// The device's store

/** The `localStorage` key under which the table keeps each file's look. */
export const TABLES_STORAGE_KEY = "vista.tables";
const TABLES_VERSION = 1;

/** One file's entry in the store: when it was last used, and its look. */
export interface StoredTable {
  usedAt: number;
  look: TableLook;
}

const INDEX = /^(0|[1-9]\d*)$/;
const CELL_KEY = /^(0|[1-9]\d*),(0|[1-9]\d*)$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readAlignment(value: unknown): Alignment | undefined {
  return ALIGNMENTS.find((align) => align === value);
}

function readWidth(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) >= MIN_COLUMN_WIDTH_PX && (value as number) <= MAX_COLUMN_WIDTH_PX
    ? (value as number)
    : undefined;
}

function readColumns(value: unknown): Map<number, ColumnLook> {
  const columns = new Map<number, ColumnLook>();
  if (!isRecord(value)) {
    return columns;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (!INDEX.test(key) || !isRecord(entry)) {
      continue;
    }
    const look = columnWith(undefined, {
      width: readWidth(entry.width),
      align: readAlignment(entry.align),
      wrap: entry.wrap === true ? true : undefined,
    });
    if (look) {
      columns.set(Number(key), look);
    }
  }
  return columns;
}

function readAlignments<Key>(value: unknown, readKey: (key: string) => Key | null): Map<Key, Alignment> {
  const aligned = new Map<Key, Alignment>();
  if (!isRecord(value)) {
    return aligned;
  }
  for (const [key, entry] of Object.entries(value)) {
    const index = readKey(key);
    const align = isRecord(entry) ? readAlignment(entry.align) : undefined;
    if (index !== null && align) {
      aligned.set(index, align);
    }
  }
  return aligned;
}

/**
 * Reads `vista.tables`, field by field: a value that is missing, of the wrong type, or out of range
 * is left out, and the rest of its file's entry is kept.
 *
 * @param text - The stored text, or null when nothing is stored.
 * @returns Each file's entry, by `{folderId}/{path}`; empty when the text isn't a store this Vista reads.
 */
export function parseStoredTables(text: string | null): Map<string, StoredTable> {
  const files = new Map<string, StoredTable>();
  let parsed: unknown;
  try {
    parsed = text === null ? null : JSON.parse(text);
  } catch {
    return files;
  }
  if (!isRecord(parsed) || parsed.version !== TABLES_VERSION || !isRecord(parsed.files)) {
    return files;
  }
  for (const [key, entry] of Object.entries(parsed.files)) {
    if (!isRecord(entry)) {
      continue;
    }
    const usedAt =
      typeof entry.usedAt === "number" && Number.isFinite(entry.usedAt) && entry.usedAt >= 0 ? entry.usedAt : 0;
    files.set(key, {
      usedAt,
      look: {
        columns: readColumns(entry.columns),
        rows: readAlignments(entry.rows, (index) => (INDEX.test(index) ? Number(index) : null)),
        cells: readAlignments(entry.cells, (index) => (CELL_KEY.test(index) ? index : null)),
      },
    });
  }
  return files;
}

function alignmentsObject<Key>(map: ReadonlyMap<Key, Alignment>): Record<string, { align: Alignment }> {
  return Object.fromEntries([...map].map(([key, align]) => [String(key), { align }]));
}

/** Writes the store's entries as `vista.tables` holds them. */
export function serializeStoredTables(files: ReadonlyMap<string, StoredTable>): string {
  return JSON.stringify({
    version: TABLES_VERSION,
    files: Object.fromEntries(
      [...files].map(([key, { usedAt, look }]) => [
        key,
        {
          usedAt,
          ...(look.columns.size > 0 && {
            columns: Object.fromEntries([...look.columns].map(([column, entry]) => [String(column), entry])),
          }),
          ...(look.rows.size > 0 && { rows: alignmentsObject(look.rows) }),
          ...(look.cells.size > 0 && { cells: alignmentsObject(look.cells) }),
        },
      ]),
    ),
  });
}
