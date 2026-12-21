// oxlint-disable jsx-a11y/prefer-tag-over-role -- the grid draws only the rows and columns in view, placed one by one, which table elements cannot lay out; the ARIA grid roles give it the same semantics
import { memo, type ReactNode } from "react";

import {
  cellAlignment,
  isCellSelected,
  isColumnWrapped,
  type NumberReading,
  type TableLook,
  type TableSelection,
} from "../../../domain/table";
import { t } from "../../../i18n";

/** A row's height and the header's, in pixels: the 32px of a field, as the cells were. */
export const ROW_HEIGHT_PX = 32;
/** The row numbers' width, in pixels. */
export const ROW_NUMBER_WIDTH_PX = 48;
/** A wrapped line's height, in pixels, and the space above and below a cell's lines. */
export const LINE_HEIGHT_PX = 20;
export const CELL_PADDING_Y_PX = 6;
/** The space left and right of a cell's text, in pixels. */
export const CELL_PADDING_X_PX = 8;

const LINE_BREAK = /\r\n|\r|\n/;

/** What a cell shows on one line: its value up to its first line break, followed by `…` when it has one. */
export function shownValue(value: string): string {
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

/** A column being dragged, by index: how far each column is moved from its place, and whether it has been let go. */
export interface ColumnDrag {
  key: string;
  offsets: Readonly<Record<string, number>>;
  isSettling: boolean;
}

interface GridRowProps {
  /** The record's index; 0 is the header. */
  row: number;
  /** The row's top in the grid and its height, in pixels. */
  top: number;
  height: number;
  /** The record's values. */
  values: readonly string[];
  /** The columns drawn, in order. */
  columns: readonly number[];
  /** Each column's left edge, after the row numbers, and the last one's right edge. */
  columnLefts: readonly number[];
  /** The row's width, all its columns' widths. */
  width: number;
  gridId: string;
  selection: TableSelection;
  /** The table's alignments and wrapped columns, and how its numbers are written. */
  look: TableLook;
  reading: NumberReading;
  /** The active cell's column when it is in this row, or -1. */
  activeColumn: number;
  /** Whether the selection touches this row, which marks its number. */
  isTouched: boolean;
  /** The header's columns the selection touches, which marks their names; only the header uses it. */
  touchedColumns?: ReadonlySet<number>;
  /** The columns a filter is set on, whose names show the filter icon; only the header uses it. */
  filteredColumns?: ReadonlySet<number>;
  /** Whether rows and columns move by dragging, which they don't on touch screens. */
  canDrag?: boolean;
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
  /** A column drag in progress, which moves the cells of the columns it passes. */
  columnDrag?: ColumnDrag | null;
  /** The table's last column, whose cells round the table's right corners. */
  lastColumn: number;
  /** Whether this is the table's last row shown, whose cells round its bottom corners. */
  isLastRow: boolean;
}

const ALIGN_CLASSES = { left: "text-left", center: "text-center", right: "text-right" } as const;

/**
 * One row of the CSV grid, the header or a record, drawn only when what it shows changes, so a scroll
 * draws only the rows it brings into view.
 */
export const GridRow = memo(function GridRow({
  row,
  top,
  height,
  values,
  columns,
  columnLefts,
  width,
  gridId,
  selection,
  look,
  reading,
  activeColumn,
  isTouched,
  touchedColumns,
  filteredColumns,
  canDrag = true,
  foundKeys,
  currentMatchKey,
  editor,
  editorColumn = -1,
  isReorderable = false,
  isDragged = false,
  offset,
  isSliding = false,
  columnDrag,
  lastColumn,
  isLastRow,
}: GridRowProps) {
  const isHeader = row === 0;
  const cells = columns.map((column) => {
    const key = `${row}:${column}`;
    const value = values[column] ?? "";
    const isWrapped = isColumnWrapped(look, column);
    const align = cellAlignment(look, { cell: { row, column }, value, reading });
    const columnOffset = columnDrag?.offsets[String(column)];
    const isColumnDragged = columnDrag?.key === String(column);
    const name = shownValue(value);
    return (
      <div
        key={column}
        id={gridCellId(gridId, row, column)}
        role={isHeader ? "columnheader" : "gridcell"}
        aria-colindex={column + 2}
        aria-selected={isCellSelected(selection, { row, column })}
        // The header's controls would otherwise join its name.
        aria-label={isHeader ? name : undefined}
        data-cell={key}
        data-column-key={isHeader ? column : undefined}
        data-column-dragging={isColumnDragged ? "" : undefined}
        data-active={activeColumn === column ? "" : undefined}
        data-find-match={foundKeys.has(key) ? (key === currentMatchKey ? "current" : "") : undefined}
        style={{
          left: ROW_NUMBER_WIDTH_PX + columnLefts[column]!,
          width: columnLefts[column + 1]! - columnLefts[column]!,
          transform: columnOffset ? `translateX(${columnOffset}px)` : undefined,
        }}
        className={`border-line absolute top-0 h-full border-r border-b ease-(--ease-move) motion-reduce:transition-none ${
          isHeader ? "group/header text-text-strong bg-frame border-t font-semibold" : ""
        } ${column === lastColumn && isHeader ? "rounded-tr-md" : ""} ${column === lastColumn && isLastRow ? "rounded-br-md" : ""} ${isHeader && touchedColumns?.has(column) ? "csv-touched" : ""} ${
          columnDrag && (!isColumnDragged || columnDrag.isSettling) ? "transition-transform duration-150" : ""
        } ${isColumnDragged ? "z-[2]" : ""}`}
      >
        {editorColumn === column ? (
          editor
        ) : isWrapped ? (
          <span
            data-cell-text
            className={`block px-2 py-1.5 leading-5 [overflow-wrap:anywhere] whitespace-pre-wrap ${ALIGN_CLASSES[align]} ${
              isHeader ? "pr-7" : ""
            }`}
          >
            {value}
          </span>
        ) : (
          <span
            data-cell-text
            className={`block truncate px-2 leading-8 ${ALIGN_CLASSES[align]} ${isHeader ? "pr-7" : ""}`}
          >
            {name}
          </span>
        )}
        {isHeader && (
          <HeaderControls
            column={column}
            name={name}
            isFiltered={filteredColumns?.has(column) === true}
            canDrag={canDrag}
          />
        )}
      </div>
    );
  });

  if (isHeader) {
    return (
      <div role="row" aria-rowindex={1} className="sticky top-0 z-20" style={{ width, height }}>
        <div
          role="columnheader"
          aria-colindex={1}
          aria-label={t("csv.row")}
          className={`bg-frame border-line sticky left-0 z-10 h-full rounded-tl-md border-t border-r border-b border-l ${
            isLastRow ? "rounded-bl-md" : ""
          }`}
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
        top,
        width,
        height,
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
        className={`bg-frame border-line sticky left-0 z-[5] h-full border-r border-b border-l ${
          isLastRow ? "rounded-bl-md" : ""
        } ${isTouched ? "csv-touched" : ""}`}
        style={{ width: ROW_NUMBER_WIDTH_PX }}
      >
        <button
          type="button"
          tabIndex={-1}
          data-row-handle
          aria-haspopup="menu"
          aria-label={t("csv.moveRow", { row })}
          title={t("csv.moveRowHint")}
          className={`text-text-faint hover:text-text-muted grid h-8 w-full place-items-center font-mono text-xs outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-inset ${
            canDrag ? "cursor-grab active:cursor-grabbing" : ""
          }`}
        >
          <span
            className={`col-start-1 row-start-1 ${canDrag ? "group-hover:invisible group-data-row-dragging:invisible" : ""}`}
          >
            {row}
          </span>
          {canDrag && (
            <i
              className="ic-grip-vertical invisible col-start-1 row-start-1 text-sm group-hover:visible group-data-row-dragging:visible"
              aria-hidden="true"
            />
          )}
        </button>
      </div>
      {cells}
    </div>
  );
});

/** A column header's move handle, filter icon, menu chevron, and resizing edge. */
function HeaderControls({
  column,
  name,
  isFiltered,
  canDrag,
}: {
  column: number;
  name: string;
  isFiltered: boolean;
  canDrag: boolean;
}) {
  const label = name || t("csv.column", { column: column + 1 });
  return (
    <>
      {/* The header itself moves the column: a press on it is taken by the grid, which starts the drag.
          This handle is where the keyboard reaches it, outlining the whole header. */}
      {canDrag && (
        <button
          type="button"
          tabIndex={-1}
          data-column-handle
          aria-label={t("csv.moveColumn", { column: label })}
          className="pointer-events-none absolute inset-0 rounded-[inherit] outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-inset"
        />
      )}
      <span className="absolute top-1 right-1 flex items-center">
        {isFiltered && (
          <i
            className="ic-funnel text-primary grid size-6 place-items-center text-xs"
            title={t("csv.filtered")}
            aria-label={t("csv.filtered")}
            role="img"
          />
        )}
        <button
          type="button"
          tabIndex={-1}
          data-column-menu
          aria-haspopup="menu"
          aria-label={t("csv.columnActions", { column: label })}
          title={t("csv.columnActions", { column: label })}
          className={`icon-button text-text-muted size-6 text-[15px] group-hover/header:visible focus-visible:visible ${
            isFiltered ? "" : "invisible pointer-coarse:visible"
          }`}
        >
          <i className="ic-chevron-down" aria-hidden="true" />
        </button>
      </span>
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- a pointer target only; the column menu and the palette reach the same widths */}
      <div
        data-column-resize
        title={t("csv.resizeColumnHint")}
        className="absolute top-0 -right-1 z-[3] h-full w-2 cursor-col-resize pointer-coarse:hidden"
      />
    </>
  );
}
