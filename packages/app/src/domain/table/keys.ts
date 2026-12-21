import type { CellPosition } from "./selection";

/** The parts of a key press the grid reads, as a `KeyboardEvent` carries them. */
export interface GridKey {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/** Where a movement key takes the active cell. */
export type GridMotion =
  | "up"
  | "down"
  | "left"
  | "right"
  | "next"
  | "previous"
  | "edgeUp"
  | "edgeDown"
  | "edgeLeft"
  | "edgeRight"
  | "rowStart"
  | "rowEnd"
  | "tableStart"
  | "tableEnd"
  | "pageUp"
  | "pageDown";

/** What a key does in the grid while no cell is edited. */
export type GridKeyAction =
  | { kind: "move"; motion: GridMotion; isExtending: boolean }
  | { kind: "selectAll" }
  | { kind: "edit" }
  | { kind: "type" }
  | { kind: "clear" }
  | { kind: "collapse" }
  | { kind: "undo" }
  | { kind: "redo" }
  | { kind: "focusBar" };

const ARROWS: Readonly<Record<string, [GridMotion, GridMotion]>> = {
  ArrowUp: ["up", "edgeUp"],
  ArrowDown: ["down", "edgeDown"],
  ArrowLeft: ["left", "edgeLeft"],
  ArrowRight: ["right", "edgeRight"],
  Home: ["rowStart", "tableStart"],
  End: ["rowEnd", "tableEnd"],
};

/**
 * Reads a key press in the grid, as the table's key table in the CSV table spec gives it. `Ctrl`
 * stands for `Cmd` on a Mac too.
 *
 * @returns What the key does, or null when it is not the grid's, so it is left to the app.
 */
export function resolveGridKey(event: GridKey): GridKeyAction | null {
  const isMod = event.ctrlKey || event.metaKey;
  if (event.altKey) {
    return null;
  }
  const arrow = ARROWS[event.key];
  if (arrow) {
    return { kind: "move", motion: isMod ? arrow[1] : arrow[0], isExtending: event.shiftKey };
  }
  if (isMod) {
    switch (event.key.toLowerCase()) {
      case "a":
        return { kind: "selectAll" };
      case "z":
        return { kind: event.shiftKey ? "redo" : "undo" };
      case "y":
        return { kind: "redo" };
      default:
        return null;
    }
  }
  switch (event.key) {
    case "PageUp":
      return { kind: "move", motion: "pageUp", isExtending: event.shiftKey };
    case "PageDown":
      return { kind: "move", motion: "pageDown", isExtending: event.shiftKey };
    case "Tab":
      return { kind: "move", motion: event.shiftKey ? "previous" : "next", isExtending: false };
    case "Enter":
      return event.shiftKey ? { kind: "move", motion: "up", isExtending: false } : { kind: "edit" };
    case "F2":
      return { kind: "edit" };
    case "Delete":
    case "Backspace":
      return { kind: "clear" };
    case "Escape":
      return { kind: "collapse" };
    case "F6":
      return event.shiftKey ? null : { kind: "focusBar" };
    default:
      // A printable character is one code point; named keys such as `Shift` or `F5` are longer.
      return [...event.key].length === 1 ? { kind: "type" } : null;
  }
}

/** The table a movement runs over: its records, its width, and how many rows a screen holds. */
export interface MotionTable {
  rows: readonly (readonly string[])[];
  columnCount: number;
  pageRows: number;
}

const STEPS: Readonly<Record<"edgeUp" | "edgeDown" | "edgeLeft" | "edgeRight", [number, number]>> = {
  edgeUp: [-1, 0],
  edgeDown: [1, 0],
  edgeLeft: [0, -1],
  edgeRight: [0, 1],
};

/**
 * Where a movement takes a cell, kept inside the table.
 *
 * @param from - The cell moving, the active cell or the end of the selection being extended.
 * @param motion - The movement.
 * @param table - The records, the table's width, and the rows in a screen.
 * @returns The cell it lands on.
 */
export function moveCell(from: CellPosition, motion: GridMotion, table: MotionTable): CellPosition {
  const lastRow = Math.max(table.rows.length - 1, 0);
  const lastColumn = Math.max(table.columnCount - 1, 0);
  const clamp = (row: number, column: number): CellPosition => ({
    row: Math.min(Math.max(row, 0), lastRow),
    column: Math.min(Math.max(column, 0), lastColumn),
  });
  switch (motion) {
    case "up":
      return clamp(from.row - 1, from.column);
    case "down":
      return clamp(from.row + 1, from.column);
    case "left":
      return clamp(from.row, from.column - 1);
    case "right":
      return clamp(from.row, from.column + 1);
    case "next":
      if (from.column < lastColumn) {
        return { row: from.row, column: from.column + 1 };
      }
      return from.row < lastRow ? { row: from.row + 1, column: 0 } : from;
    case "previous":
      if (from.column > 0) {
        return { row: from.row, column: from.column - 1 };
      }
      return from.row > 0 ? { row: from.row - 1, column: lastColumn } : from;
    case "rowStart":
      return { row: from.row, column: 0 };
    case "rowEnd":
      return { row: from.row, column: lastColumn };
    case "tableStart":
      return { row: 0, column: 0 };
    case "tableEnd":
      return { row: lastRow, column: lastColumn };
    case "pageUp":
      return clamp(from.row - table.pageRows, from.column);
    case "pageDown":
      return clamp(from.row + table.pageRows, from.column);
    default:
      return moveToEdge(from, STEPS[motion], table, clamp);
  }
}

/**
 * Excel's `Ctrl` + arrow: along a run of filled cells, to its last one; from a filled cell before a
 * gap, or from an empty one, to the next filled cell; with none ahead, to the table's edge.
 */
function moveToEdge(
  from: CellPosition,
  [rowStep, columnStep]: [number, number],
  table: MotionTable,
  clamp: (row: number, column: number) => CellPosition,
): CellPosition {
  const isFilled = (row: number, column: number) => (table.rows[row]?.[column] ?? "") !== "";
  const isInside = (row: number, column: number) =>
    row >= 0 && row < table.rows.length && column >= 0 && column < table.columnCount;
  let row = from.row + rowStep;
  let column = from.column + columnStep;
  if (!isInside(row, column)) {
    return from;
  }
  if (isFilled(from.row, from.column) && isFilled(row, column)) {
    while (isInside(row + rowStep, column + columnStep) && isFilled(row + rowStep, column + columnStep)) {
      row += rowStep;
      column += columnStep;
    }
    return { row, column };
  }
  while (isInside(row, column) && !isFilled(row, column)) {
    row += rowStep;
    column += columnStep;
  }
  return clamp(row, column);
}
