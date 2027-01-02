import { describe, expect, it } from "vitest";

import {
  addColumn,
  addRow,
  clearCells,
  columnCountOf,
  deleteColumns,
  fillCells,
  deleteRows,
  insertColumns,
  insertRows,
  invertLineMap,
  moveColumns,
  moveRow,
  moveRows,
  setCell,
  sortRows,
} from "./edits";
import { extendSelection, selectCell, addCellToSelection } from "./selection";

describe("table edits", () => {
  const rows = [
    ["Name", "Age"],
    ["Ada", "36"],
    ["Bob", "25"],
  ];

  it("counts the widest record's columns, one at least", () => {
    expect(columnCountOf([["a"], ["b", "c", "d"]])).toBe(3);
    expect(columnCountOf([[]])).toBe(1);
  });

  it("writes a cell, padding a short record, and leaves the other records shared", () => {
    const next = setCell([["a", "b", "c"], ["x"]], { row: 1, column: 2, value: "z" });

    expect(next).toEqual([
      ["a", "b", "c"],
      ["x", "", "z"],
    ]);
    const before = [["a"], ["b"]];
    expect(setCell(before, { row: 1, column: 0, value: "c" })[0]).toBe(before[0]);
  });

  it("returns the same records when a write changes nothing", () => {
    expect(setCell(rows, { row: 1, column: 0, value: "Ada" })).toBe(rows);
  });

  it("clears every selected cell, in every range", () => {
    const selection = addCellToSelection(extendSelection(selectCell({ row: 1, column: 0 }), { row: 2, column: 0 }), {
      row: 0,
      column: 1,
    });

    expect(clearCells(rows, selection)).toEqual([
      ["Name", ""],
      ["", "36"],
      ["", "25"],
    ]);
  });

  it("adds an empty row as wide as the table", () => {
    expect(addRow([["a", "b"], ["c"]])).toEqual([["a", "b"], ["c"], ["", ""]]);
  });

  it("adds an empty column after the widest record", () => {
    expect(addColumn([["a", "b"], ["c"]])).toEqual([
      ["a", "b", ""],
      ["c", "", ""],
    ]);
  });

  it("moves a row below the header, and never moves the header", () => {
    expect(moveRow(rows, { from: 1, to: 2 })).toEqual([
      ["Name", "Age"],
      ["Bob", "25"],
      ["Ada", "36"],
    ]);
    expect(moveRow(rows, { from: 2, to: 0 })).toEqual([
      ["Name", "Age"],
      ["Bob", "25"],
      ["Ada", "36"],
    ]);
    expect(moveRow(rows, { from: 0, to: 2 })).toBe(rows);
  });
});

describe("inserting and deleting rows and columns", () => {
  const rows = [
    ["A", "B", "C"],
    ["1", "2", "3"],
    ["4", "5", "6"],
  ];

  it("inserts empty rows as wide as the table, and maps the rows after them down", () => {
    const edit = insertRows(rows, { at: 2, count: 2 });

    expect(edit.rows).toEqual([
      ["A", "B", "C"],
      ["1", "2", "3"],
      ["", "", ""],
      ["", "", ""],
      ["4", "5", "6"],
    ]);
    expect(edit.lines.rows).toEqual([0, 1, 4]);
  });

  it("never inserts a row above the header", () => {
    expect(insertRows(rows, { at: 0, count: 1 }).rows[0]).toEqual(["A", "B", "C"]);
  });

  it("deletes rows below the header, and maps the deleted ones to -1", () => {
    const edit = deleteRows(rows, [0, 1]);

    expect(edit.rows).toEqual([
      ["A", "B", "C"],
      ["4", "5", "6"],
    ]);
    expect(edit.lines.rows).toEqual([0, -1, 1]);
  });

  it("inserts empty columns in every record, padding a short one", () => {
    const edit = insertColumns([["A", "B"], ["1"]], { at: 1, count: 1 });

    expect(edit.rows).toEqual([
      ["A", "", "B"],
      ["1", "", ""],
    ]);
    expect(edit.lines.columns).toEqual([0, 2]);
  });

  it("deletes columns from every record", () => {
    const edit = deleteColumns(rows, [0, 2]);

    expect(edit.rows).toEqual([["B"], ["2"], ["5"]]);
    expect(edit.lines.columns).toEqual([-1, 0, -1]);
  });
});

describe("moving rows and columns", () => {
  const rows = [["H"], ["a"], ["b"], ["c"], ["d"]];

  it("moves several rows together, landing the first where it is asked", () => {
    const edit = moveRows(rows, { indexes: [1, 3], to: 2 });

    expect(edit.rows).toEqual([["H"], ["b"], ["a"], ["c"], ["d"]]);
    expect(edit.lines.rows).toEqual([0, 2, 1, 3, 4]);
  });

  it("keeps the header first and the block inside the table", () => {
    expect(moveRows(rows, { indexes: [3, 4], to: 0 }).rows).toEqual([["H"], ["c"], ["d"], ["a"], ["b"]]);
    expect(moveRows(rows, { indexes: [1], to: 9 }).rows).toEqual([["H"], ["b"], ["c"], ["d"], ["a"]]);
  });

  it("returns the same records when nothing moves", () => {
    expect(moveRows(rows, { indexes: [2], to: 2 }).rows).toBe(rows);
  });

  it("moves columns in every record, header included", () => {
    const edit = moveColumns(
      [
        ["A", "B", "C"],
        ["1", "2"],
      ],
      { indexes: [0], to: 2 },
    );

    expect(edit.rows).toEqual([
      ["B", "C", "A"],
      ["2", "", "1"],
    ]);
    expect(edit.lines.columns).toEqual([2, 0, 1]);
  });

  it("inverts a map, leaving inserted lines without a source", () => {
    expect(invertLineMap([0, -1, 1], 2)).toEqual([0, 2]);
    expect(invertLineMap([0, 1, 4], 5)).toEqual([0, 1, -1, -1, 2]);
  });
});

describe("sorting", () => {
  const compareText = new Intl.Collator("en", { sensitivity: "accent" }).compare;
  const sort = (values: string[], direction: "ascending" | "descending", decimalComma = false) =>
    sortRows([["Value"], ...values.map((value) => [value])], { column: 0, direction, compareText, decimalComma })
      .rows.slice(1)
      .map((row) => row[0]);

  it("compares numbers as numbers, not as text", () => {
    expect(sort(["10", "9", "-2", "1.5"], "ascending")).toEqual(["-2", "1.5", "9", "10"]);
  });

  it("orders text ignoring case and keeps equal values in their order", () => {
    const rows = [
      ["Name", "N"],
      ["bob", "1"],
      ["Ada", "2"],
      ["BOB", "3"],
      ["ada", "4"],
    ];
    const sorted = sortRows(rows, { column: 0, direction: "ascending", compareText, decimalComma: false }).rows;

    expect(sorted.map((row) => row[1])).toEqual(["N", "2", "4", "1", "3"]);
  });

  it("keeps equal values in their order when sorting Z to A too", () => {
    const rows = [
      ["N", "id"],
      ["a", "1"],
      ["b", "2"],
      ["A", "3"],
    ];
    const sorted = sortRows(rows, { column: 0, direction: "descending", compareText, decimalComma: false }).rows;

    expect(sorted.map((row) => row[1])).toEqual(["id", "2", "1", "3"]);
  });

  it("puts empty cells last in both directions", () => {
    expect(sort(["b", "", "a"], "ascending")).toEqual(["a", "b", ""]);
    expect(sort(["b", "", "a"], "descending")).toEqual(["b", "a", ""]);
  });

  it("puts numbers before text from A to Z, and after it from Z to A", () => {
    expect(sort(["x", "2", "1"], "ascending")).toEqual(["1", "2", "x"]);
    expect(sort(["x", "2", "1"], "descending")).toEqual(["x", "2", "1"]);
  });

  it("reads a decimal comma in a file whose separator isn't a comma", () => {
    expect(sort(["1,5", "1,25"], "ascending", true)).toEqual(["1,25", "1,5"]);
  });

  it("keeps the header first and maps each row to its new place", () => {
    const edit = sortRows([["V"], ["b"], ["a"]], {
      column: 0,
      direction: "ascending",
      compareText,
      decimalComma: false,
    });

    expect(edit.rows[0]).toEqual(["V"]);
    expect(edit.lines.rows).toEqual([0, 2, 1]);
  });
});

describe("the fill handle", () => {
  const column = (rows: readonly (readonly string[])[], index = 0) => rows.map((row) => row[index] ?? "");

  it("continues a column of numbers that grow by the same step", () => {
    const rows = [["N"], ["10"], ["20"], ["30"], [""], [""]];
    const next = fillCells(rows, {
      source: { top: 1, left: 0, bottom: 3, right: 0 },
      target: { top: 1, left: 0, bottom: 5, right: 0 },
      decimalComma: false,
    });

    expect(column(next)).toEqual(["N", "10", "20", "30", "40", "50"]);
  });

  it("continues a row of numbers when filled right, keeping their decimal places and mark", () => {
    const next = fillCells(
      [
        ["A", "B", "C", "D"],
        ["1,5", "2,0", "", ""],
      ],
      {
        source: { top: 1, left: 0, bottom: 1, right: 1 },
        target: { top: 1, left: 0, bottom: 1, right: 3 },
        decimalComma: true,
      },
    );

    expect(next[1]).toEqual(["1,5", "2,0", "2,5", "3,0"]);
  });

  it("repeats values that don't grow by one step", () => {
    const rows = [["N"], ["1"], ["2"], ["4"], [""], [""], [""]];
    const next = fillCells(rows, {
      source: { top: 1, left: 0, bottom: 3, right: 0 },
      target: { top: 1, left: 0, bottom: 6, right: 0 },
      decimalComma: false,
    });

    expect(column(next)).toEqual(["N", "1", "2", "4", "1", "2", "4"]);
  });

  it("repeats a single value, and text", () => {
    const rows = [["N"], ["7"], ["a"], [""], [""]];
    expect(
      column(
        fillCells(rows, {
          source: { top: 1, left: 0, bottom: 1, right: 0 },
          target: { top: 1, left: 0, bottom: 2, right: 0 },
          decimalComma: false,
        }),
      ),
    ).toEqual(["N", "7", "7", "", ""]);
    expect(
      column(
        fillCells(rows, {
          source: { top: 1, left: 0, bottom: 2, right: 0 },
          target: { top: 1, left: 0, bottom: 4, right: 0 },
          decimalComma: false,
        }),
      ),
    ).toEqual(["N", "7", "a", "7", "a"]);
  });

  it("repeats a block of several columns down, each column in turn", () => {
    const rows = [
      ["A", "B"],
      ["1", "x"],
      ["2", "y"],
      ["", ""],
      ["", ""],
    ];
    const next = fillCells(rows, {
      source: { top: 1, left: 0, bottom: 2, right: 1 },
      target: { top: 1, left: 0, bottom: 4, right: 1 },
      decimalComma: false,
    });

    expect(next.slice(3)).toEqual([
      ["1", "x"],
      ["2", "y"],
    ]);
  });
});
