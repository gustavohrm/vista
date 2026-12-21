import { describe, expect, it } from "vitest";

import { createFindPattern } from "../find";
import { findCells, replaceInValue } from "./find";

const query = (text: string) => ({ text, caseSensitive: false, wholeWord: false, regexp: false });

describe("findCells", () => {
  it("lists the cells whose value matches, header included, in reading order", () => {
    const rows = [
      ["Name", "Age"],
      ["Ana", "36"],
      ["Bob", "a"],
    ];

    expect(findCells(rows, createFindPattern(query("a"))!)).toEqual([
      { row: 0, column: 0 },
      { row: 0, column: 1 },
      { row: 1, column: 0 },
      { row: 2, column: 1 },
    ]);
  });
});

describe("replaceInValue", () => {
  it("replaces every match in a cell's value", () => {
    expect(replaceInValue("banana", createFindPattern(query("an"))!, () => "AN")).toBe("bANANa");
  });
});
