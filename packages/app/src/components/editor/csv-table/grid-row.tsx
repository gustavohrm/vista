// oxlint-disable jsx-a11y/prefer-tag-over-role -- the grid draws only the rows and columns in view, placed one by one, which table elements cannot lay out; the ARIA grid roles give it the same semantics
import { memo, type ReactNode } from "react";

import { isCellSelected, type TableSelection } from "../../../domain/table";
import { t } from "../../../i18n";

/** A row's height and the header's, in pixels: the 32px of a field, as the cells were. */
export const ROW_HEIGHT_PX = 32;
/** The row numbers' width, in pixels. */
export const ROW_NUMBER_WIDTH_PX = 48;
/** A column's width, in pixels, as the CSV table spec gives the default. */
export const COLUMN_WIDTH_PX = 120;

const LINE_BREAK = /\r\n|\r|\n/;

/** What a cell shows: its value up to its first line break, followed by `…` when it has one. */
function shownValue(value: string): string {
  const lineBreak = value.search(LINE_BREAK);
  return lineBreak < 0 ? value : `${value.slice(0, lineBreak)}…`;
}

/**
 * The id of a cell's element, which the grid names as its active descendant.
 *
 * @param gridId - The grid's own id.
 * @param row - The cell's record index.
 * @param column - The cell's column index.
 * @returns The element's id.
 */
export function gridCellId(gridId: string, row: number, column: number): string {
  return `${gridId}-${row}-${column}`;
}

interface GridRowProps {
  /** The record's index; 0 is the header. */
  row: number;
  /** The record's values. */
  values: readonly string[];
  /** The columns drawn, in order. */
  columns: readonly number[];
  /** Each column's left edge, after the row numbers. */
  columnLefts: readonly number[];
  /** The row's width, all its columns' widths. */
  width: number;
  gridId: string;
  selection: TableSelection;
  /** The active cell's column when it is in this row, or -1. */
  activeColumn: number;
  /** Whether the selection touches this row, which marks its number. */
  isTouched: boolean;
  /** The header's columns the selection touches, which marks their names; only the header uses it. */
  touchedColumns?: ReadonlySet<number>;
  /** The cells find matches, as `row:column` keys, and the current one. */
  foundKeys: ReadonlySet<string>;
  currentMatchKey: string | null;
  /** The field the edited cell shows in place of its value, and its column, when this row has it. */
  editor?: ReactNode;
  editorColumn?: number;
  /** Whether the row takes part in a row drag, which only rows in one run do. */
  isReorderable?: boolean;
  isDragged?: boolean;
  /** The row's drag offset, in pixels, and whether it slides to it. */
  offset?: number;
  isSliding?: boolean;
}

/**
 * One row of the CSV grid, the header or a record, drawn only when what it shows changes, so a scroll
 * draws only the rows it brings into view.
 */
export const GridRow = memo(function GridRow({
  row,
  values,
  columns,
  columnLefts,
  width,
  gridId,
  selection,
  activeColumn,
  isTouched,
  touchedColumns,
  foundKeys,
  currentMatchKey,
  editor,
  editorColumn = -1,
  isReorderable = false,
  isDragged = false,
  offset,
  isSliding = false,
}: GridRowProps) {
  const isHeader = row === 0;
  const cells = columns.map((column) => {
    const key = `${row}:${column}`;
    const value = values[column] ?? "";
    return (
      <div
        key={column}
        id={gridCellId(gridId, row, column)}
        role={isHeader ? "columnheader" : "gridcell"}
        aria-colindex={column + 2}
        aria-selected={isCellSelected(selection, { row, column })}
        data-cell={key}
        data-active={activeColumn === column ? "" : undefined}
        data-find-match={foundKeys.has(key) ? (key === currentMatchKey ? "current" : "") : undefined}
        style={{ left: ROW_NUMBER_WIDTH_PX + columnLefts[column]!, width: COLUMN_WIDTH_PX }}
        className={`border-line absolute top-0 h-full border-r border-b ${
          isHeader ? "text-text-strong bg-frame font-semibold" : ""
        } ${isHeader && touchedColumns?.has(column) ? "csv-touched" : ""}`}
      >
        {editorColumn === column ? (
          editor
        ) : (
          <span data-cell-text className="block truncate px-2 leading-8">
            {shownValue(value)}
          </span>
        )}
      </div>
    );
  });

  if (isHeader) {
    return (
      <div role="row" aria-rowindex={1} className="sticky top-0 z-20" style={{ width, height: ROW_HEIGHT_PX }}>
        <div
          role="columnheader"
          aria-colindex={1}
          aria-label={t("csv.row")}
          className="bg-frame border-line sticky left-0 z-10 h-full border-r border-b"
          style={{ width: ROW_NUMBER_WIDTH_PX }}
        />
        {cells}
      </div>
    );
  }

  return (
    <div
      role="row"
      aria-rowindex={row + 1}
      data-row={row}
      data-row-key={isReorderable ? row : undefined}
      data-row-dragging={isDragged ? "" : undefined}
      style={{
        top: row * ROW_HEIGHT_PX,
        width,
        height: ROW_HEIGHT_PX,
        transform: offset ? `translateY(${offset}px)` : undefined,
      }}
      // The dragged row stays under the pointer and above the rows it passes; the others, and the dragged
      // one once released, slide. Keyboard moves are instant.
      className={`group absolute left-0 ease-(--ease-move) motion-reduce:transition-none ${isDragged ? "z-10" : ""} ${
        isSliding ? "transition-transform duration-150" : ""
      }`}
    >
      <div
        role="rowheader"
        aria-colindex={1}
        className={`bg-frame border-line sticky left-0 z-[5] h-full border-r border-b ${isTouched ? "csv-touched" : ""}`}
        style={{ width: ROW_NUMBER_WIDTH_PX }}
      >
        <button
          type="button"
          tabIndex={-1}
          data-row-handle
          aria-label={t("csv.moveRow", { row })}
          title={t("csv.moveRowHint")}
          className="text-text-faint hover:text-text-muted grid h-full w-full cursor-grab place-items-center font-mono text-xs outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-inset active:cursor-grabbing"
        >
          <span className="col-start-1 row-start-1 group-hover:invisible group-data-row-dragging:invisible">{row}</span>
          <i
            className="ic-grip-vertical invisible col-start-1 row-start-1 text-sm group-hover:visible group-data-row-dragging:visible"
            aria-hidden="true"
          />
        </button>
      </div>
      {cells}
    </div>
  );
});
