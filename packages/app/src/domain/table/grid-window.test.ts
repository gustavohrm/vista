import { describe, expect, it } from "vitest";

import { cellAt, columnLefts, revealCell, rowHeightOf, rowTopOf, visibleWindow, type GridLayout } from "./grid-window";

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

describe("rows of different heights", () => {
  // A 30px header, then rows 30, 90, 30, 30… tall, as wrapped cells make them.
  const heights = [30, 30, 90, ...Array.from({ length: 97 }, () => 30)];
  const tall: GridLayout = { ...layout, rowTops: columnLefts(heights) };

  it("draws the rows whose boxes are in view", () => {
    const viewport = { scrollTop: 60, scrollLeft: 0, width: 350, height: 150 };

    expect(visibleWindow({ viewport, rowCount: 100, layout: tall, overscan: { rows: 0, columns: 0 } })).toMatchObject({
      firstRow: 2,
      lastRow: 4,
    });
  });

  it("scrolls a tall row into view whole", () => {
    const viewport = { scrollTop: 0, scrollLeft: 0, width: 350, height: 120 };

    expect(revealCell({ row: 2, column: 0 }, viewport, tall).scrollTop).toBe(30);
  });

  it("gives each row's top and height", () => {
    expect(rowTopOf(tall, 3)).toBe(150);
    expect(rowHeightOf(tall, 2)).toBe(90);
    expect(rowTopOf(layout, 3)).toBe(90);
  });
});

describe("cellAt", () => {
  it("finds the shown row and the column under a point, keeping it inside the table", () => {
    expect(cellAt(layout, { x: 55, y: 10 }, 100)).toEqual({ row: 0, column: 0 });
    expect(cellAt(layout, { x: 260, y: 95 }, 100)).toEqual({ row: 3, column: 2 });
    expect(cellAt(layout, { x: 10, y: 9000 }, 100)).toEqual({ row: 99, column: 0 });
    expect(cellAt(layout, { x: 99_999, y: 40 }, 100)).toEqual({ row: 1, column: 19 });
  });

  it("follows rows of their own heights", () => {
    const tall: GridLayout = {
      ...layout,
      rowTops: columnLefts([30, 30, 90, 30, ...Array.from({ length: 96 }, () => 30)]),
    };

    expect(cellAt(tall, { x: 60, y: 100 }, 100)).toEqual({ row: 2, column: 0 });
  });
});
