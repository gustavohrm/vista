import { describe, expect, it } from "vitest";

import { columnLefts, revealCell, visibleWindow, type GridLayout } from "./grid-window";

// A header and rows 30px tall, row numbers 50px wide, and columns 100px wide.
const layout: GridLayout = {
  headerHeight: 30,
  rowHeight: 30,
  rowNumberWidth: 50,
  columnLefts: columnLefts(Array.from({ length: 20 }, () => 100)),
};

describe("columnLefts", () => {
  it("gives each column's left edge, and the right edge of the last", () => {
    expect(columnLefts([100, 50, 80])).toEqual([0, 100, 150, 230]);
  });
});

describe("visibleWindow", () => {
  it("draws the body rows and columns in view, and the overscan beyond each edge", () => {
    const viewport = { scrollTop: 0, scrollLeft: 0, width: 350, height: 330 };

    expect(visibleWindow({ viewport, rowCount: 1000, layout, overscan: { rows: 2, columns: 1 } })).toEqual({
      firstRow: 1,
      lastRow: 12,
      firstColumn: 0,
      lastColumn: 3,
    });
  });

  it("follows the scroll, the header and row numbers covering the top and left of the view", () => {
    const viewport = { scrollTop: 300, scrollLeft: 250, width: 350, height: 330 };

    expect(visibleWindow({ viewport, rowCount: 1000, layout, overscan: { rows: 0, columns: 0 } })).toEqual({
      firstRow: 11,
      lastRow: 20,
      firstColumn: 2,
      lastColumn: 5,
    });
  });

  it("stays inside a small table", () => {
    const viewport = { scrollTop: 0, scrollLeft: 0, width: 2000, height: 2000 };

    expect(
      visibleWindow({
        viewport,
        rowCount: 3,
        layout: { ...layout, columnLefts: columnLefts([100, 100]) },
        overscan: { rows: 5, columns: 5 },
      }),
    ).toEqual({ firstRow: 1, lastRow: 2, firstColumn: 0, lastColumn: 1 });
  });

  it("draws no body row for a table that is only a header", () => {
    const viewport = { scrollTop: 0, scrollLeft: 0, width: 500, height: 500 };

    const window = visibleWindow({ viewport, rowCount: 1, layout, overscan: { rows: 2, columns: 1 } });

    expect(window.lastRow).toBeLessThan(window.firstRow);
  });
});

describe("revealCell", () => {
  const viewport = { scrollTop: 300, scrollLeft: 300, width: 350, height: 330 };

  it("leaves the scroll alone for a cell in view", () => {
    expect(revealCell({ row: 13, column: 4 }, viewport, layout)).toEqual({ scrollTop: 300, scrollLeft: 300 });
  });

  it("scrolls a cell above or left of the view out from under the header and row numbers", () => {
    expect(revealCell({ row: 5, column: 1 }, viewport, layout)).toEqual({ scrollTop: 120, scrollLeft: 100 });
  });

  it("scrolls a cell below or right of the view to its edge", () => {
    expect(revealCell({ row: 30, column: 9 }, viewport, layout)).toEqual({ scrollTop: 600, scrollLeft: 700 });
  });

  it("scrolls only sideways for a header cell, which is always in view", () => {
    expect(revealCell({ row: 0, column: 4 }, viewport, layout)).toEqual({ scrollTop: 300, scrollLeft: 300 });
  });
});
