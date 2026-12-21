import type { CellPosition } from "./selection";

/**
 * How the grid lays out its cells, in pixels. The header row and the row numbers stay in view over
 * the top and left of the scrolled cells.
 */
export interface GridLayout {
  headerHeight: number;
  rowHeight: number;
  rowNumberWidth: number;
  /** Each column's left edge from the first column's, and the last column's right edge after them. */
  columnLefts: readonly number[];
}

/** Where the grid is scrolled, and the size of what shows of it. */
export interface GridViewport {
  scrollTop: number;
  scrollLeft: number;
  width: number;
  height: number;
}

/** The body rows, by record index, and the columns the grid draws, inclusive. */
export interface GridWindow {
  firstRow: number;
  lastRow: number;
  firstColumn: number;
  lastColumn: number;
}

/** Each column's left edge, given their widths, then the last column's right edge. */
export function columnLefts(widths: readonly number[]): number[] {
  const lefts = [0];
  for (const width of widths) {
    lefts.push(lefts.at(-1)! + width);
  }
  return lefts;
}

/** The column whose box holds `x`, measured from the first column's left edge. */
function columnAt(lefts: readonly number[], x: number): number {
  let low = 0;
  let high = lefts.length - 2;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (lefts[middle]! <= x) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return Math.max(low, 0);
}

/**
 * The rows and columns the grid draws: those in view, and `overscan` more beyond each edge, so a
 * scroll shows drawn cells before the next render catches up. The header is drawn apart, always.
 *
 * @returns The window; `lastRow` is below `firstRow` when the table has no row below its header.
 */
export function visibleWindow(options: {
  viewport: GridViewport;
  rowCount: number;
  layout: GridLayout;
  overscan: { rows: number; columns: number };
}): GridWindow {
  const { viewport, rowCount, layout, overscan } = options;
  const columnCount = layout.columnLefts.length - 1;
  const bodyBottom = viewport.scrollTop + viewport.height - layout.headerHeight;
  const firstInView = Math.floor(viewport.scrollTop / layout.rowHeight) + 1;
  const lastInView = Math.ceil(bodyBottom / layout.rowHeight);
  const columnsRight = viewport.scrollLeft + viewport.width - layout.rowNumberWidth;
  return {
    firstRow: Math.max(firstInView - overscan.rows, 1),
    lastRow: Math.min(lastInView + overscan.rows, rowCount - 1),
    firstColumn: Math.max(columnAt(layout.columnLefts, viewport.scrollLeft) - overscan.columns, 0),
    lastColumn: Math.min(
      columnAt(layout.columnLefts, Math.max(columnsRight - 1, 0)) + overscan.columns,
      columnCount - 1,
    ),
  };
}

/**
 * Where to scroll so a cell shows whole, clear of the header and the row numbers over it. A cell
 * already in view leaves the scroll as it is; the header's cells only scroll sideways.
 */
export function revealCell(
  cell: CellPosition,
  viewport: GridViewport,
  layout: GridLayout,
): { scrollTop: number; scrollLeft: number } {
  let { scrollTop, scrollLeft } = viewport;
  if (cell.row > 0) {
    const top = layout.headerHeight + (cell.row - 1) * layout.rowHeight;
    const bottom = top + layout.rowHeight;
    if (top < scrollTop + layout.headerHeight) {
      scrollTop = top - layout.headerHeight;
    } else if (bottom > scrollTop + viewport.height) {
      scrollTop = bottom - viewport.height;
    }
  }
  const left = layout.rowNumberWidth + (layout.columnLefts[cell.column] ?? 0);
  const right = layout.rowNumberWidth + (layout.columnLefts[cell.column + 1] ?? left);
  if (left < scrollLeft + layout.rowNumberWidth) {
    scrollLeft = left - layout.rowNumberWidth;
  } else if (right > scrollLeft + viewport.width) {
    scrollLeft = right - viewport.width;
  }
  return { scrollTop, scrollLeft };
}
