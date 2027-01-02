/** A cell of the table: its record, the header being 0, and its column, both from 0. */
export interface CellPosition {
  row: number;
  column: number;
}

/** A rectangle of cells, from the cell it started at to the one it was extended to. */
export interface CellRange {
  anchor: CellPosition;
  focus: CellPosition;
}

/** A range's edges, inclusive. */
export interface CellBounds {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/**
 * What is selected in the table: the active cell, and one or more ranges. `Shift` extends the last
 * range; `Ctrl` adds one. The active cell is always in a range.
 */
export interface TableSelection {
  active: CellPosition;
  ranges: readonly CellRange[];
}

/** The table's size, in records (header included) and columns. */
export interface TableBounds {
  rowCount: number;
  columnCount: number;
}

/** A run of whole rows or columns, from the one first pressed to the one the selection reached. */
export interface LineSpan {
  from: number;
  to: number;
}

export function rangeBounds(range: CellRange): CellBounds {
  return {
    top: Math.min(range.anchor.row, range.focus.row),
    left: Math.min(range.anchor.column, range.focus.column),
    bottom: Math.max(range.anchor.row, range.focus.row),
    right: Math.max(range.anchor.column, range.focus.column),
  };
}

export function selectCell(cell: CellPosition): TableSelection {
  return { active: cell, ranges: [{ anchor: cell, focus: cell }] };
}

/** Extends the last range to `focus`, keeping the active cell, as `Shift` does. */
export function extendSelection(selection: TableSelection, focus: CellPosition): TableSelection {
  const last = selection.ranges.at(-1) ?? { anchor: selection.active, focus: selection.active };
  return { active: selection.active, ranges: [...selection.ranges.slice(0, -1), { anchor: last.anchor, focus }] };
}

/** Adds a cell as a range of its own and makes it active, as `Ctrl+click` does. */
export function addCellToSelection(selection: TableSelection, cell: CellPosition): TableSelection {
  return { active: cell, ranges: [...selection.ranges, { anchor: cell, focus: cell }] };
}

function rowRange(span: LineSpan, bounds: TableBounds): CellRange {
  return {
    anchor: { row: span.from, column: 0 },
    focus: { row: span.to, column: Math.max(bounds.columnCount - 1, 0) },
  };
}

function columnRange(span: LineSpan, bounds: TableBounds): CellRange {
  return {
    anchor: { row: 0, column: span.from },
    focus: { row: Math.max(bounds.rowCount - 1, 0), column: span.to },
  };
}

/** Selects whole rows, the first cell of the row first pressed active. */
export function selectRows(span: LineSpan, bounds: TableBounds): TableSelection {
  const range = rowRange(span, bounds);
  return { active: range.anchor, ranges: [range] };
}

/** Selects whole columns, header included, the header cell of the column first pressed active. */
export function selectColumns(span: LineSpan, bounds: TableBounds): TableSelection {
  const range = columnRange(span, bounds);
  return { active: range.anchor, ranges: [range] };
}

/** Adds a whole row or column to the selection and makes its first cell active, as `Ctrl+click` on its number or header does. */
export function addLinesToSelection(
  selection: TableSelection,
  line: { axis: "row" | "column"; index: number },
  bounds: TableBounds,
): TableSelection {
  const span = { from: line.index, to: line.index };
  const range = line.axis === "row" ? rowRange(span, bounds) : columnRange(span, bounds);
  return { active: range.anchor, ranges: [...selection.ranges, range] };
}

export function selectAll(active: CellPosition, bounds: TableBounds): TableSelection {
  return {
    active,
    ranges: [{ anchor: { row: 0, column: 0 }, focus: { row: bounds.rowCount - 1, column: bounds.columnCount - 1 } }],
  };
}

export function isCellSelected(selection: TableSelection, cell: CellPosition): boolean {
  return selection.ranges.some((range) => {
    const { top, left, bottom, right } = rangeBounds(range);
    return cell.row >= top && cell.row <= bottom && cell.column >= left && cell.column <= right;
  });
}

/** Whether the selection holds more than the active cell. */
export function isSingleCell(selection: TableSelection): boolean {
  if (selection.ranges.length !== 1) {
    return false;
  }
  const { top, left, bottom, right } = rangeBounds(selection.ranges[0]!);
  return top === bottom && left === right;
}

function uniqueSorted(values: Iterable<number>): number[] {
  return [...new Set(values)].sort((a, b) => a - b);
}

function* spanOf(from: number, to: number) {
  for (let index = from; index <= to; index++) {
    yield index;
  }
}

/** The rows the selection covers from its first column to its last, in order. */
export function wholeRows(selection: TableSelection, bounds: TableBounds): number[] {
  return uniqueSorted(
    selection.ranges.flatMap((range) => {
      const { top, left, bottom, right } = rangeBounds(range);
      return left === 0 && right >= bounds.columnCount - 1 ? [...spanOf(top, bottom)] : [];
    }),
  );
}

/** The columns the selection covers from the header to the last row, in order. */
export function wholeColumns(selection: TableSelection, bounds: TableBounds): number[] {
  return uniqueSorted(
    selection.ranges.flatMap((range) => {
      const { top, left, bottom, right } = rangeBounds(range);
      return top === 0 && bottom >= bounds.rowCount - 1 ? [...spanOf(left, right)] : [];
    }),
  );
}

/** Every row the selection touches, in order. */
export function selectionRows(selection: TableSelection): number[] {
  return uniqueSorted(
    selection.ranges.flatMap((range) => {
      const { top, bottom } = rangeBounds(range);
      return [...spanOf(top, bottom)];
    }),
  );
}

/** Every column the selection touches, in order. */
export function selectionColumns(selection: TableSelection): number[] {
  return uniqueSorted(
    selection.ranges.flatMap((range) => {
      const { left, right } = rangeBounds(range);
      return [...spanOf(left, right)];
    }),
  );
}

function clampCell(cell: CellPosition, bounds: TableBounds): CellPosition {
  return {
    row: Math.min(Math.max(cell.row, 0), Math.max(bounds.rowCount - 1, 0)),
    column: Math.min(Math.max(cell.column, 0), Math.max(bounds.columnCount - 1, 0)),
  };
}

/** Pulls the selection back inside a table that has fewer rows or columns than it reached. */
export function clampSelection(selection: TableSelection, bounds: TableBounds): TableSelection {
  return {
    active: clampCell(selection.active, bounds),
    ranges: selection.ranges.map((range) => ({
      anchor: clampCell(range.anchor, bounds),
      focus: clampCell(range.focus, bounds),
    })),
  };
}
