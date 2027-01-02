import { describe, expect, it } from "vitest";

import { moveCell, resolveGridKey, type GridKey } from "./keys";

const key = (value: string, modifiers: Partial<Omit<GridKey, "key">> = {}): GridKey => ({
  key: value,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...modifiers,
});

describe("resolveGridKey", () => {
  it.each([
    ["ArrowUp", "up"],
    ["ArrowDown", "down"],
    ["ArrowLeft", "left"],
    ["ArrowRight", "right"],
    ["Home", "rowStart"],
    ["End", "rowEnd"],
    ["PageUp", "pageUp"],
    ["PageDown", "pageDown"],
  ] as const)("moves the active cell with %s", (value, motion) => {
    expect(resolveGridKey(key(value))).toEqual({ kind: "move", motion, isExtending: false });
  });

  it("extends the selection with Shift and a movement key", () => {
    expect(resolveGridKey(key("ArrowRight", { shiftKey: true }))).toEqual({
      kind: "move",
      motion: "right",
      isExtending: true,
    });
    expect(resolveGridKey(key("End", { shiftKey: true, ctrlKey: true }))).toEqual({
      kind: "move",
      motion: "tableEnd",
      isExtending: true,
    });
  });

  it("moves to the edge of the data with Ctrl and an arrow, Cmd on a Mac", () => {
    expect(resolveGridKey(key("ArrowDown", { ctrlKey: true }))).toEqual({
      kind: "move",
      motion: "edgeDown",
      isExtending: false,
    });
    expect(resolveGridKey(key("ArrowLeft", { metaKey: true }))).toEqual({
      kind: "move",
      motion: "edgeLeft",
      isExtending: false,
    });
  });

  it("moves to the table's corners with Ctrl+Home and Ctrl+End", () => {
    expect(resolveGridKey(key("Home", { ctrlKey: true }))).toMatchObject({ motion: "tableStart" });
    expect(resolveGridKey(key("End", { ctrlKey: true }))).toMatchObject({ motion: "tableEnd" });
  });

  it("moves with Tab and Shift+Tab without extending the selection", () => {
    expect(resolveGridKey(key("Tab"))).toEqual({ kind: "move", motion: "next", isExtending: false });
    expect(resolveGridKey(key("Tab", { shiftKey: true }))).toEqual({
      kind: "move",
      motion: "previous",
      isExtending: false,
    });
  });

  it("edits with Enter or F2, and moves up with Shift+Enter", () => {
    expect(resolveGridKey(key("Enter"))).toEqual({ kind: "edit" });
    expect(resolveGridKey(key("F2"))).toEqual({ kind: "edit" });
    expect(resolveGridKey(key("Enter", { shiftKey: true }))).toEqual({
      kind: "move",
      motion: "up",
      isExtending: false,
    });
  });

  it("starts typing over the cell with a printable character", () => {
    expect(resolveGridKey(key("a"))).toEqual({ kind: "type" });
    expect(resolveGridKey(key("Ç", { shiftKey: true }))).toEqual({ kind: "type" });
    expect(resolveGridKey(key(" "))).toEqual({ kind: "type" });
    expect(resolveGridKey(key("a", { ctrlKey: true }))).toEqual({ kind: "selectAll" });
    expect(resolveGridKey(key("b", { ctrlKey: true }))).toBeNull();
  });

  it("clears the selection with Delete and Backspace", () => {
    expect(resolveGridKey(key("Delete"))).toEqual({ kind: "clear" });
    expect(resolveGridKey(key("Backspace"))).toEqual({ kind: "clear" });
  });

  it("undoes with Ctrl+Z and redoes with Ctrl+Y or Ctrl+Shift+Z", () => {
    expect(resolveGridKey(key("z", { ctrlKey: true }))).toEqual({ kind: "undo" });
    expect(resolveGridKey(key("y", { ctrlKey: true }))).toEqual({ kind: "redo" });
    expect(resolveGridKey(key("Z", { ctrlKey: true, shiftKey: true }))).toEqual({ kind: "redo" });
  });

  it("collapses the selection with Escape and leaves for the cell bar with F6", () => {
    expect(resolveGridKey(key("Escape"))).toEqual({ kind: "collapse" });
    expect(resolveGridKey(key("F6"))).toEqual({ kind: "focusBar" });
  });

  it("leaves other keys to the app", () => {
    expect(resolveGridKey(key("F5"))).toBeNull();
    expect(resolveGridKey(key("s", { ctrlKey: true }))).toBeNull();
    expect(resolveGridKey(key("ArrowDown", { altKey: true }))).toBeNull();
  });
});

describe("moveCell", () => {
  // Header, then four rows; column 1 holds a gap at row 2.
  const rows = [
    ["Name", "Age", "City"],
    ["Ada", "36", "London"],
    ["Bob", "", "Paris"],
    ["Cy", "41", ""],
    ["Di", "52", "Rome"],
  ];
  const table = { rows, columnCount: 3, pageRows: 2 };

  it("stops at the table's edges", () => {
    expect(moveCell({ row: 0, column: 0 }, "up", table)).toEqual({ row: 0, column: 0 });
    expect(moveCell({ row: 4, column: 2 }, "right", table)).toEqual({ row: 4, column: 2 });
  });

  it("moves to the next row's first cell after the last column with Tab, and back with Shift+Tab", () => {
    expect(moveCell({ row: 1, column: 2 }, "next", table)).toEqual({ row: 2, column: 0 });
    expect(moveCell({ row: 2, column: 0 }, "previous", table)).toEqual({ row: 1, column: 2 });
    expect(moveCell({ row: 4, column: 2 }, "next", table)).toEqual({ row: 4, column: 2 });
  });

  it("moves to the row's first and last cells, and to the table's corners", () => {
    expect(moveCell({ row: 2, column: 1 }, "rowStart", table)).toEqual({ row: 2, column: 0 });
    expect(moveCell({ row: 2, column: 1 }, "rowEnd", table)).toEqual({ row: 2, column: 2 });
    expect(moveCell({ row: 2, column: 1 }, "tableStart", table)).toEqual({ row: 0, column: 0 });
    expect(moveCell({ row: 2, column: 1 }, "tableEnd", table)).toEqual({ row: 4, column: 2 });
  });

  it("moves a screen at a time with PageUp and PageDown", () => {
    expect(moveCell({ row: 1, column: 1 }, "pageDown", table)).toEqual({ row: 3, column: 1 });
    expect(moveCell({ row: 3, column: 1 }, "pageDown", table)).toEqual({ row: 4, column: 1 });
    expect(moveCell({ row: 1, column: 1 }, "pageUp", table)).toEqual({ row: 0, column: 1 });
  });

  it("moves to the last filled cell of a run with Ctrl and an arrow, as Excel does", () => {
    expect(moveCell({ row: 0, column: 0 }, "edgeDown", table)).toEqual({ row: 4, column: 0 });
    expect(moveCell({ row: 0, column: 1 }, "edgeDown", table)).toEqual({ row: 1, column: 1 });
  });

  it("jumps over empty cells to the next filled one, or to the edge when there is none", () => {
    expect(moveCell({ row: 1, column: 1 }, "edgeDown", table)).toEqual({ row: 3, column: 1 });
    expect(moveCell({ row: 3, column: 1 }, "edgeRight", table)).toEqual({ row: 3, column: 2 });
    expect(moveCell({ row: 2, column: 1 }, "edgeUp", table)).toEqual({ row: 1, column: 1 });
    expect(moveCell({ row: 4, column: 2 }, "edgeLeft", table)).toEqual({ row: 4, column: 0 });
  });
});
