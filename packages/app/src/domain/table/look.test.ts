import { describe, expect, it } from "vitest";

import {
  cellAlignment,
  EMPTY_LOOK,
  parseStoredTables,
  remapLook,
  selectionAlignment,
  serializeStoredTables,
  setAlignment,
  setColumnWidth,
  columnWidthOf,
  setWrap,
  type TableLook,
} from "./look";
import { extendSelection, selectCell, selectColumns, selectRows } from "./selection";

const POINT = { decimalComma: false };
const bounds = { rowCount: 4, columnCount: 3 };

function look(parts: Partial<TableLook>): TableLook {
  return { ...EMPTY_LOOK, ...parts };
}

describe("alignment", () => {
  it("aligns numbers right and anything else left when nothing is set", () => {
    expect(cellAlignment(EMPTY_LOOK, { cell: { row: 1, column: 0 }, value: " 12.5 ", reading: POINT })).toBe("right");
    expect(cellAlignment(EMPTY_LOOK, { cell: { row: 1, column: 0 }, value: "1,000", reading: POINT })).toBe("left");
  });

  it("takes the cell's own alignment, then its row's, then its column's", () => {
    const set = look({
      columns: new Map([[0, { align: "center" }]]),
      rows: new Map([[2, "right"]]),
      cells: new Map([["2,0", "left"]]),
    });
    const at = (row: number) => cellAlignment(set, { cell: { row, column: 0 }, value: "x", reading: POINT });

    expect(at(2)).toBe("left");
    expect(cellAlignment(set, { cell: { row: 2, column: 1 }, value: "x", reading: POINT })).toBe("right");
    expect(at(1)).toBe("center");
  });

  it("sets whole columns' alignment and clears their cells' own", () => {
    const before = look({
      cells: new Map([
        ["1,1", "right"],
        ["1,2", "right"],
      ]),
    });
    const next = setAlignment(before, {
      selection: selectColumns({ from: 1, to: 1 }, bounds),
      bounds,
      align: "center",
    });

    expect(next.columns.get(1)?.align).toBe("center");
    expect([...next.cells]).toEqual([["1,2", "right"]]);
  });

  it("sets whole rows' alignment and clears their cells' own", () => {
    const before = look({ cells: new Map([["2,0", "right"]]) });
    const next = setAlignment(before, { selection: selectRows({ from: 2, to: 2 }, bounds), bounds, align: "left" });

    expect(next.rows.get(2)).toBe("left");
    expect(next.cells.size).toBe(0);
  });

  it("shows a column's new alignment in a row that has its own, and leaves the rest of that row", () => {
    const before = look({ rows: new Map([[2, "center"]]) });
    const next = setAlignment(before, {
      selection: selectColumns({ from: 1, to: 1 }, bounds),
      bounds,
      align: "left",
    });
    const at = (column: number) => cellAlignment(next, { cell: { row: 2, column }, value: "1", reading: POINT });

    expect(at(1)).toBe("left");
    expect(at(0)).toBe("center");
  });

  it("aligns the whole table over the rows' own alignment, and keeps nothing for them", () => {
    const before = look({ rows: new Map([[2, "center"]]), cells: new Map([["1,1", "right"]]) });
    const next = setAlignment(before, {
      selection: selectColumns({ from: 0, to: bounds.columnCount - 1 }, bounds),
      bounds,
      align: "left",
    });

    expect(cellAlignment(next, { cell: { row: 2, column: 0 }, value: "1", reading: POINT })).toBe("left");
    expect(next.rows.size).toBe(0);
    expect(next.cells.size).toBe(0);
  });

  it("sets a range of cells' own alignment", () => {
    const next = setAlignment(EMPTY_LOOK, {
      selection: extendSelection(selectCell({ row: 1, column: 0 }), { row: 2, column: 0 }),
      bounds,
      align: "right",
    });

    expect([...next.cells.keys()]).toEqual(["1,0", "2,0"]);
  });

  it("reports the alignment the whole selection shares, or none", () => {
    const rows = [["A"], ["1"], ["2"]];
    const all = extendSelection(selectCell({ row: 1, column: 0 }), { row: 2, column: 0 });

    expect(selectionAlignment(EMPTY_LOOK, { rows, selection: all, reading: POINT })).toBe("right");
    expect(
      selectionAlignment(EMPTY_LOOK, {
        rows,
        selection: extendSelection(selectCell({ row: 0, column: 0 }), { row: 2, column: 0 }),
        reading: POINT,
      }),
    ).toBeNull();
  });
});

describe("widths and wrapping", () => {
  it("gives a column 120 pixels until it is resized, within 40 to 2,000", () => {
    expect(columnWidthOf(EMPTY_LOOK, 0)).toBe(120);
    expect(columnWidthOf(setColumnWidth(EMPTY_LOOK, { column: 0, width: 10 }), 0)).toBe(40);
    expect(columnWidthOf(setColumnWidth(EMPTY_LOOK, { column: 0, width: 5000.4 }), 0)).toBe(2000);
    expect(setColumnWidth(EMPTY_LOOK, { column: 0, width: 120 }).columns.size).toBe(0);
  });

  it("wraps and unwraps columns, keeping only what differs from the defaults", () => {
    const wrapped = setWrap(EMPTY_LOOK, { columns: [0, 2], wrap: true });

    expect([...wrapped.columns]).toEqual([
      [0, { wrap: true }],
      [2, { wrap: true }],
    ]);
    expect(setWrap(wrapped, { columns: [0, 2], wrap: false }).columns.size).toBe(0);
  });
});

describe("following rows and columns", () => {
  it("moves what is kept with its row and column, and drops what was deleted", () => {
    const before = look({
      columns: new Map([
        [0, { width: 200 }],
        [1, { align: "right" }],
      ]),
      rows: new Map([
        [1, "center"],
        [2, "left"],
      ]),
      cells: new Map([["2,1", "left"]]),
    });
    const next = remapLook(before, { rows: [0, -1, 1], columns: [1, 0] });

    expect([...next.columns]).toEqual([
      [1, { width: 200 }],
      [0, { align: "right" }],
    ]);
    expect([...next.rows]).toEqual([[1, "left"]]);
    expect([...next.cells]).toEqual([["1,0", "left"]]);
  });
});

describe("vista.tables", () => {
  it("reads what it wrote", () => {
    const files = new Map([
      [
        "f1/data.csv",
        {
          usedAt: 5,
          look: look({
            columns: new Map([[0, { width: 180, align: "right", wrap: true }]]),
            rows: new Map([[4, "center"]]),
            cells: new Map([["4,2", "left"]]),
          }),
        },
      ],
    ]);
    const text = serializeStoredTables(files);

    expect(JSON.parse(text)).toEqual({
      version: 1,
      files: {
        "f1/data.csv": {
          usedAt: 5,
          columns: { "0": { width: 180, align: "right", wrap: true } },
          rows: { "4": { align: "center" } },
          cells: { "4,2": { align: "left" } },
        },
      },
    });
    expect(parseStoredTables(text)).toEqual(files);
  });

  it("ignores a bad value field by field", () => {
    const text = JSON.stringify({
      version: 1,
      files: {
        "f/a.csv": {
          usedAt: 1,
          columns: {
            "0": { width: 30, align: "middle", wrap: true },
            x: { width: 100 },
            "1": { width: 99.5 },
            "2": { width: 300 },
          },
          rows: { "-1": { align: "left" }, "3": "right", "4": { align: "center" } },
          cells: { "4": { align: "left" }, "1,2": { align: "right" } },
        },
        "f/b.csv": "nope",
        "f/c.csv": { columns: { "0": { width: 50 } } },
      },
    });
    const files = parseStoredTables(text);

    expect([...files.get("f/a.csv")!.look.columns]).toEqual([
      [0, { wrap: true }],
      [2, { width: 300 }],
    ]);
    expect([...files.get("f/a.csv")!.look.rows]).toEqual([[4, "center"]]);
    expect([...files.get("f/a.csv")!.look.cells]).toEqual([["1,2", "right"]]);
    expect(files.has("f/b.csv")).toBe(false);
    expect(files.get("f/c.csv")?.usedAt).toBe(0);
  });

  it("reads nothing from text that isn't the store", () => {
    expect(parseStoredTables(null).size).toBe(0);
    expect(parseStoredTables("{").size).toBe(0);
    expect(parseStoredTables('{"version":2,"files":{"a":{"usedAt":1}}}').size).toBe(0);
  });
});
