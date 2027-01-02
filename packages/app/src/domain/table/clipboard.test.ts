import { describe, expect, it } from "vitest";

import { copySelection, parseClipboard, pasteValues } from "./clipboard";
import { addCellToSelection, extendSelection, rangeBounds, selectCell } from "./selection";

describe("copySelection", () => {
  const rows = [
    ["Name", "Note"],
    ["Ada", 'said "hi"\tthen'],
    ["Bob", "two\nlines"],
  ];

  it("copies the selection as tab-separated text, quoting values that hold a tab, line break, or quote", () => {
    const selection = extendSelection(selectCell({ row: 0, column: 0 }), { row: 2, column: 1 });

    expect(copySelection(rows, selection).text).toBe('Name\tNote\nAda\t"said ""hi""\tthen"\nBob\t"two\nlines"');
  });

  it("copies an HTML table beside the text, with line breaks as <br> and markup escaped", () => {
    const selection = extendSelection(selectCell({ row: 2, column: 0 }), { row: 2, column: 1 });

    expect(copySelection([["<b>&</b>"], ...rows.slice(1)], selection).html).toBe(
      "<table><tr><td>Bob</td><td>two<br>lines</td></tr></table>",
    );
  });

  it("copies the first range of several", () => {
    const selection = addCellToSelection(selectCell({ row: 1, column: 0 }), { row: 2, column: 1 });

    expect(copySelection(rows, selection).text).toBe("Ada");
  });
});

describe("parseClipboard", () => {
  it("reads tab-separated text into rows, ignoring the final line break", () => {
    expect(parseClipboard({ text: "a\tb\r\nc\td\r\n" })).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("reads quoted values that hold tabs and line breaks, as Excel writes them", () => {
    expect(parseClipboard({ text: '"x\ty"\t"one\ntwo"\nz\t' })).toEqual([
      ["x\ty", "one\ntwo"],
      ["z", ""],
    ]);
  });

  it("reads plain text with no tab and no line break as one value, quotes and all", () => {
    expect(parseClipboard({ text: '"quoted" text' })).toEqual([['"quoted" text']]);
  });

  it("reads an HTML table in place of the text", () => {
    const html =
      "<meta charset='utf-8'><table><tbody><tr><th>Name</th><th>Age</th></tr><tr><td>Ada<br>L.</td><td> 36 </td></tr></tbody></table>";

    expect(parseClipboard({ text: "ignored", html })).toEqual([
      ["Name", "Age"],
      ["Ada\nL.", "36"],
    ]);
  });

  it("reads the text when the HTML holds no table", () => {
    expect(parseClipboard({ text: "a\tb", html: "<p>a b</p>" })).toEqual([["a", "b"]]);
  });

  it("reads nothing from empty text", () => {
    expect(parseClipboard({ text: "" })).toEqual([]);
  });
});

describe("pasteValues", () => {
  const rows = [
    ["Name", "Age"],
    ["Ada", "36"],
  ];

  it("writes over the cells from the active cell right and down, and selects what it wrote", () => {
    const result = pasteValues(rows, selectCell({ row: 0, column: 0 }), [
      ["N", "A"],
      ["B", "1"],
    ]);

    expect(result.rows).toEqual([
      ["N", "A"],
      ["B", "1"],
    ]);
    expect(rangeBounds(result.selection.ranges[0]!)).toEqual({ top: 0, left: 0, bottom: 1, right: 1 });
    expect(result.selection.active).toEqual({ row: 0, column: 0 });
  });

  it("adds rows and columns when what is pasted reaches past the table, keeping every row as wide", () => {
    const result = pasteValues(rows, selectCell({ row: 1, column: 1 }), [
      ["x", "y"],
      ["z", "w"],
    ]);

    expect(result.rows).toEqual([
      ["Name", "Age", ""],
      ["Ada", "x", "y"],
      ["", "z", "w"],
    ]);
  });

  it("builds a table pasted into an empty one", () => {
    expect(pasteValues([[""]], selectCell({ row: 0, column: 0 }), [["a", "b"], ["c"]]).rows).toEqual([
      ["a", "b"],
      ["c", ""],
    ]);
  });

  it("writes a single value into every cell of a selection of several", () => {
    const selection = addCellToSelection(extendSelection(selectCell({ row: 0, column: 0 }), { row: 1, column: 0 }), {
      row: 1,
      column: 1,
    });

    const result = pasteValues(rows, selection, [["v"]]);

    expect(result.rows).toEqual([
      ["v", "Age"],
      ["v", "v"],
    ]);
    expect(result.selection).toBe(selection);
  });

  it("leaves the table as it was when nothing is pasted", () => {
    const selection = selectCell({ row: 0, column: 0 });

    expect(pasteValues(rows, selection, []).rows).toBe(rows);
  });
});
