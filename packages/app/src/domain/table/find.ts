import { findMatches } from "../find";
import type { Replacer } from "../search/replace";
import type { TableRows } from "./edits";
import type { CellPosition } from "./selection";

/** The cells whose value holds a match of `pattern`, header included, row by row. */
export function findCells(rows: TableRows, pattern: RegExp): CellPosition[] {
  const cells: CellPosition[] = [];
  rows.forEach((record, row) => {
    record.forEach((value, column) => {
      if (value !== "" && findMatches(value, pattern).length > 0) {
        cells.push({ row, column });
      }
    });
  });
  return cells;
}

/** A cell's value with every match of `pattern` in it replaced, as the find bar's replace makes it. */
export function replaceInValue(value: string, pattern: RegExp, replacer: Replacer): string {
  let next = "";
  let end = 0;
  for (const { from, to } of findMatches(value, pattern)) {
    next += value.slice(end, from) + replacer(value, from, value.slice(from, to));
    end = to;
  }
  return next + value.slice(end);
}
