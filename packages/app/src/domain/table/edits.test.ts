import { describe, expect, it } from "vitest";

import { addColumn, addRow, clearCells, columnCountOf, moveRow, setCell } from "./edits";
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
