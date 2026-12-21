import { describe, expect, it } from "vitest";

import { distinctValues, hiddenRowsFor, isFilterSet } from "./filter";

describe("filters", () => {
  const rows = [["City"], ["Lisbon"], ["Porto"], ["lisbon"], [""], ["Faro"]];
  const compareText = new Intl.Collator("en", { sensitivity: "accent" }).compare;

  it("keeps the rows whose value contains the text, ignoring case", () => {
    const filters = new Map([[0, { contains: "LIS", hidden: new Set<string>() }]]);

    expect([...hiddenRowsFor(rows, filters)]).toEqual([2, 4, 5]);
  });

  it("hides the rows whose value is unchecked", () => {
    const filters = new Map([[0, { contains: "", hidden: new Set(["Porto", ""]) }]]);

    expect([...hiddenRowsFor(rows, filters)]).toEqual([2, 4]);
  });

  it("keeps a row only when every filtered column keeps it", () => {
    const table = [
      ["A", "B"],
      ["x", "1"],
      ["x", "2"],
      ["y", "1"],
    ];
    const filters = new Map([
      [0, { contains: "x", hidden: new Set<string>() }],
      [1, { contains: "", hidden: new Set(["2"]) }],
    ]);

    expect([...hiddenRowsFor(table, filters)]).toEqual([2, 3]);
  });

  it("tells a set filter from an empty one", () => {
    expect(isFilterSet({ contains: "", hidden: new Set() })).toBe(false);
    expect(isFilterSet({ contains: " ", hidden: new Set() })).toBe(true);
    expect(isFilterSet({ contains: "", hidden: new Set(["a"]) })).toBe(true);
  });

  it("lists a column's distinct values in order, up to a limit", () => {
    expect(distinctValues(rows, { column: 0, compareText })).toEqual({
      values: ["Faro", "Lisbon", "lisbon", "Porto", ""],
      isComplete: true,
    });
    expect(distinctValues(rows, { column: 0, compareText, limit: 2 })).toEqual({
      values: ["Lisbon", "Porto"],
      isComplete: false,
    });
  });
});
