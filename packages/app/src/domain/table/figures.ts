import { selectedCells } from "./edits";
import type { TableRows } from "./edits";
import { parseTableNumber, type NumberReading } from "./numbers";
import type { TableSelection } from "./selection";

/** What the status bar says about the numbers a selection holds. */
export interface SelectionFigures {
  sum: number;
  average: number;
  /** How many of the selected cells are numbers. */
  count: number;
}

/**
 * The sum, average, and count of the numbers a selection holds, by the number rule.
 *
 * @param options - How the file writes decimals, and which rows are shown, so a filter's hidden rows
 *   are left out.
 * @returns The figures, or null when the selection holds fewer than two cells or no number.
 */
export function selectionFigures(
  rows: TableRows,
  selection: TableSelection,
  options: NumberReading & { isRowShown?: (row: number) => boolean },
): SelectionFigures | null {
  const { isRowShown } = options;
  let cells = 0;
  let sum = 0;
  let count = 0;
  for (const { row, column } of selectedCells(selection)) {
    if (isRowShown && row > 0 && !isRowShown(row)) {
      continue;
    }
    cells++;
    const number = parseTableNumber(rows[row]?.[column] ?? "", options);
    if (number !== null) {
      sum += number;
      count++;
    }
  }
  return cells < 2 || count === 0 ? null : { sum, average: sum / count, count };
}
