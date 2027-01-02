import { describe, expect, it } from "vitest";

import { selectionFigures } from "./figures";
import { extendSelection, selectCell } from "./selection";

const POINT = { decimalComma: false };

describe("the selection's figures", () => {
  const rows = [
    ["Item", "Price"],
    ["a", "10"],
    ["b", "2.5"],
    ["c", "n/a"],
    ["d", ""],
  ];
  const column = extendSelection(selectCell({ row: 0, column: 1 }), { row: 4, column: 1 });

  it("sums, averages, and counts the numbers the selection holds", () => {
    expect(selectionFigures(rows, column, POINT)).toEqual({ sum: 12.5, average: 6.25, count: 2 });
  });

  it("has none for a single cell or a selection without a number", () => {
    expect(selectionFigures(rows, selectCell({ row: 1, column: 1 }), POINT)).toBeNull();
    expect(
      selectionFigures(rows, extendSelection(selectCell({ row: 1, column: 0 }), { row: 4, column: 0 }), POINT),
    ).toBeNull();
  });

  it("leaves out rows a filter hides", () => {
    expect(selectionFigures(rows, column, { ...POINT, isRowShown: (row) => row !== 1 })).toEqual({
      sum: 2.5,
      average: 2.5,
      count: 1,
    });
  });
});
