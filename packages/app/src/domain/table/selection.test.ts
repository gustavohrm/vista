import { describe, expect, it } from "vitest";

import {
  addCellToSelection,
  addLinesToSelection,
  clampSelection,
  extendSelection,
  isCellSelected,
  rangeBounds,
  selectAll,
  selectCell,
  selectColumns,
  selectRows,
  selectionColumns,
  selectionRows,
  wholeColumns,
  wholeRows,
} from "./selection";

const BOUNDS = { rowCount: 5, columnCount: 4 };

describe("table selection", () => {
  it("selects a single cell and makes it active", () => {
    const selection = selectCell({ row: 2, column: 1 });

    expect(selection.active).toEqual({ row: 2, column: 1 });
    expect(isCellSelected(selection, { row: 2, column: 1 })).toBe(true);
    expect(isCellSelected(selection, { row: 2, column: 2 })).toBe(false);
  });

  it("extends a range from the active cell, which stays where it was", () => {
    const selection = extendSelection(selectCell({ row: 3, column: 2 }), { row: 1, column: 0 });

    expect(selection.active).toEqual({ row: 3, column: 2 });
    expect(rangeBounds(selection.ranges[0]!)).toEqual({ top: 1, left: 0, bottom: 3, right: 2 });
    expect(isCellSelected(selection, { row: 2, column: 1 })).toBe(true);
    expect(isCellSelected(selection, { row: 4, column: 1 })).toBe(false);
  });

  it("adds a cell with Ctrl, keeping the ranges before it, and makes it active", () => {
    const selection = addCellToSelection(selectCell({ row: 1, column: 1 }), { row: 3, column: 3 });

    expect(selection.active).toEqual({ row: 3, column: 3 });
    expect(selection.ranges).toHaveLength(2);
    expect(isCellSelected(selection, { row: 1, column: 1 })).toBe(true);
    expect(isCellSelected(selection, { row: 3, column: 3 })).toBe(true);
  });

  it("selects whole rows, with the first cell of the first row active", () => {
    const selection = selectRows({ from: 3, to: 2 }, BOUNDS);

    expect(selection.active).toEqual({ row: 3, column: 0 });
    expect(wholeRows(selection, BOUNDS)).toEqual([2, 3]);
    expect(wholeColumns(selection, BOUNDS)).toEqual([]);
  });

  it("selects whole columns, the header included", () => {
    const selection = selectColumns({ from: 1, to: 2 }, BOUNDS);

    expect(selection.active).toEqual({ row: 0, column: 1 });
    expect(wholeColumns(selection, BOUNDS)).toEqual([1, 2]);
    expect(isCellSelected(selection, { row: 0, column: 2 })).toBe(true);
  });

  it("adds a row to a selection with Ctrl", () => {
    const selection = addLinesToSelection(selectRows({ from: 1, to: 1 }, BOUNDS), { axis: "row", index: 4 }, BOUNDS);

    expect(wholeRows(selection, BOUNDS)).toEqual([1, 4]);
    expect(selection.active).toEqual({ row: 4, column: 0 });
  });

  it("selects every cell, keeping the active cell", () => {
    const selection = selectAll({ row: 2, column: 2 }, BOUNDS);

    expect(selection.active).toEqual({ row: 2, column: 2 });
    expect(wholeRows(selection, BOUNDS)).toEqual([0, 1, 2, 3, 4]);
    expect(wholeColumns(selection, BOUNDS)).toEqual([0, 1, 2, 3]);
  });

  it("lists the rows and columns a selection touches, once each, in order", () => {
    const selection = addCellToSelection(extendSelection(selectCell({ row: 3, column: 1 }), { row: 1, column: 2 }), {
      row: 2,
      column: 3,
    });

    expect(selectionRows(selection)).toEqual([1, 2, 3]);
    expect(selectionColumns(selection)).toEqual([1, 2, 3]);
  });

  it("keeps a selection inside a table that shrank", () => {
    const selection = clampSelection(extendSelection(selectCell({ row: 4, column: 3 }), { row: 2, column: 1 }), {
      rowCount: 3,
      columnCount: 2,
    });

    expect(selection.active).toEqual({ row: 2, column: 1 });
    expect(rangeBounds(selection.ranges[0]!)).toEqual({ top: 2, left: 1, bottom: 2, right: 1 });
  });
});
