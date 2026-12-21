import { afterEach, describe, expect, it } from "vitest";

import { alignColumn, cellAt, deleteColumn, deleteRow, insertColumn, insertRow, moveColumn, moveRow } from "./tables";
import { createTestEditor, type TestEditor } from "./test-editor";

let editor: TestEditor | null = null;

const TABLE = "| A | B |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |\n";

async function open(markdown = TABLE): Promise<TestEditor & { table: number }> {
  editor = await createTestEditor(markdown);
  let table = -1;
  editor.view.state.doc.descendants((node, pos) => {
    if (table === -1 && node.type.name === "table") {
      table = pos;
    }
    return table === -1;
  });
  return { ...editor, table };
}

afterEach(async () => {
  await editor?.destroy();
  editor = null;
});

describe("the table commands", () => {
  it("finds the row and column of the cell the cursor is in", async () => {
    const { view, placeCursor, table } = await open();
    placeCursor("4");

    expect(cellAt(view.state, view.state.selection.from)).toEqual({ table, row: 2, column: 1 });
  });

  it("inserts a row, its cells aligned as the column is", async () => {
    const { run, markdown, table } = await open("| A | B |\n| :-: | --: |\n| 1 | 2 |\n");

    expect(run(insertRow(table, 1))).toBe(true);

    expect(markdown()).toBe("|  A  |  B |\n| :-: | -: |\n|     |    |\n|  1  |  2 |\n");
  });

  it("inserts no row above the header", async () => {
    const { run, table } = await open();

    expect(run(insertRow(table, 0))).toBe(false);
  });

  it("moves a row, but never the header or a row into its place", async () => {
    const { run, markdown, table } = await open();

    expect(run(moveRow(table, 2, 1))).toBe(true);
    expect(markdown()).toBe("| A | B |\n| - | - |\n| 3 | 4 |\n| 1 | 2 |\n");
    expect(run(moveRow(table, 1, 0))).toBe(false);
    expect(run(moveRow(table, 0, 1))).toBe(false);
  });

  it("deletes a row, but never the header or the last row under it", async () => {
    const { run, markdown, table } = await open();

    expect(run(deleteRow(table, 0))).toBe(false);
    expect(run(deleteRow(table, 1))).toBe(true);
    expect(markdown()).toBe("| A | B |\n| - | - |\n| 3 | 4 |\n");
    expect(run(deleteRow(table, 1))).toBe(false);
  });

  it("inserts a column in every row", async () => {
    const { run, markdown, table } = await open();

    expect(run(insertColumn(table, 1))).toBe(true);

    expect(markdown()).toBe("| A |   | B |\n| - | - | - |\n| 1 |   | 2 |\n| 3 |   | 4 |\n");
  });

  it("moves a column with its alignment", async () => {
    const { run, markdown, table } = await open("| A | B |\n| :-- | --: |\n| 1 | 2 |\n");

    expect(run(moveColumn(table, 1, 0))).toBe(true);

    expect(markdown()).toBe("|  B | A  |\n| -: | :- |\n|  2 | 1  |\n");
  });

  it("deletes a column, but never the only one", async () => {
    const { run, markdown, table } = await open();

    expect(run(deleteColumn(table, 0))).toBe(true);
    expect(markdown()).toBe("| B |\n| - |\n| 2 |\n| 4 |\n");
    expect(run(deleteColumn(table, 0))).toBe(false);
  });

  it.each([
    ["left", ":-"],
    ["center", ":-:"],
    ["right", "-:"],
  ] as const)("aligns a column %s, writing it in the delimiter row", async (alignment, delimiter) => {
    const { run, markdown, table } = await open();

    expect(run(alignColumn(table, 1, alignment))).toBe(true);

    expect(markdown().split("\n")[1]).toBe(`| - | ${delimiter} |`);
  });
});
