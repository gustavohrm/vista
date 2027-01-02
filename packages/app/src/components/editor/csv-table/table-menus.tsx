import type { ReactNode } from "react";

import type { Alignment, SortDirection } from "../../../domain/table";
import { t } from "../../../i18n";
import { MENU_SEPARATOR, type MenuEntry } from "../../menu/menu";

/** A separator, typed as an entry so it stays one inside the lists built below. */
const SEPARATOR: MenuEntry = MENU_SEPARATOR;

/** What the table's menus do, each on the rows or columns given. */
export interface TableOperations {
  insertRows: (where: "above" | "below", rows: readonly number[]) => void;
  insertColumns: (where: "left" | "right", columns: readonly number[]) => void;
  deleteRows: (rows: readonly number[]) => void;
  deleteColumns: (columns: readonly number[]) => void;
  sort: (column: number, direction: SortDirection) => void;
  openFilter: (column: number) => void;
  clearFilter: (column: number) => void;
  clearAllFilters: () => void;
  align: (align: Alignment) => void;
  toggleWrap: () => void;
  /** Moves rows one place up (-1) or down (1), or columns one place left or right. */
  moveRows: (rows: readonly number[], step: -1 | 1) => void;
  moveColumns: (columns: readonly number[], step: -1 | 1) => void;
}

/** The table the menus act on. */
export interface TableMenuContext {
  operations: TableOperations;
  rowCount: number;
  columnCount: number;
  /** Whether the menus offer Move Up, Move Down, Move Left, and Move Right, which touch screens use. */
  isTouch: boolean;
}

const insertColumnItems = (context: TableMenuContext, columns: readonly number[]): MenuEntry[] => [
  {
    label: t("csv.insertColumnLeft", { count: columns.length }),
    icon: <i className="ic-arrow-left-to-line" aria-hidden="true" />,
    onSelect: () => context.operations.insertColumns("left", columns),
  },
  {
    label: t("csv.insertColumnRight", { count: columns.length }),
    icon: <i className="ic-arrow-right-to-line" aria-hidden="true" />,
    onSelect: () => context.operations.insertColumns("right", columns),
  },
];

const sortItems = (context: TableMenuContext, column: number): MenuEntry[] => [
  {
    label: t("commands.table.sortAscending"),
    icon: <i className="ic-arrow-up-a-z" aria-hidden="true" />,
    onSelect: () => context.operations.sort(column, "ascending"),
  },
  {
    label: t("commands.table.sortDescending"),
    icon: <i className="ic-arrow-down-z-a" aria-hidden="true" />,
    onSelect: () => context.operations.sort(column, "descending"),
  },
];

const filterItem = (context: TableMenuContext, column: number): MenuEntry => ({
  label: t("csv.filterMenu"),
  icon: <i className="ic-funnel" aria-hidden="true" />,
  onSelect: () => context.operations.openFilter(column),
});

const deleteColumnsItem = (context: TableMenuContext, columns: readonly number[]): MenuEntry => ({
  label: t("csv.deleteColumn", { count: columns.length }),
  icon: <i className="ic-trash-2" aria-hidden="true" />,
  destructive: true,
  // A table keeps at least one column.
  disabled: columns.length >= context.columnCount,
  onSelect: () => context.operations.deleteColumns(columns),
});

const deleteRowsItem = (context: TableMenuContext, rows: readonly number[]): MenuEntry => ({
  label: t("csv.deleteRow", { count: rows.length }),
  icon: <i className="ic-trash-2" aria-hidden="true" />,
  destructive: true,
  onSelect: () => context.operations.deleteRows(rows),
});

const moveColumnItems = (context: TableMenuContext, columns: readonly number[]): MenuEntry[] =>
  context.isTouch
    ? [
        SEPARATOR,
        {
          label: t("csv.moveLeft"),
          icon: <i className="ic-arrow-left" aria-hidden="true" />,
          disabled: Math.min(...columns) === 0,
          onSelect: () => context.operations.moveColumns(columns, -1),
        },
        {
          label: t("csv.moveRight"),
          icon: <i className="ic-arrow-right" aria-hidden="true" />,
          disabled: Math.max(...columns) >= context.columnCount - 1,
          onSelect: () => context.operations.moveColumns(columns, 1),
        },
      ]
    : [];

const moveRowItems = (context: TableMenuContext, rows: readonly number[]): MenuEntry[] =>
  context.isTouch
    ? [
        SEPARATOR,
        {
          label: t("csv.moveUp"),
          icon: <i className="ic-arrow-up" aria-hidden="true" />,
          disabled: Math.min(...rows) <= 1,
          onSelect: () => context.operations.moveRows(rows, -1),
        },
        {
          label: t("csv.moveDown"),
          icon: <i className="ic-arrow-down" aria-hidden="true" />,
          disabled: Math.max(...rows) >= context.rowCount - 1,
          onSelect: () => context.operations.moveRows(rows, 1),
        },
      ]
    : [];

/**
 * The column menu, a header's chevron opens: inserting, sorting, filtering, and deleting.
 *
 * @param target - The columns it acts on, those selected, and the column whose chevron opened it.
 */
export function columnMenuEntries(
  context: TableMenuContext,
  target: { columns: readonly number[]; column: number; isFiltered: boolean },
): MenuEntry[] {
  const { columns, column } = target;
  return [
    ...insertColumnItems(context, columns),
    SEPARATOR,
    ...sortItems(context, column),
    filterItem(context, column),
    ...(target.isFiltered
      ? [
          {
            label: t("csv.clearFilter"),
            icon: <i className="ic-filter-x" aria-hidden="true" />,
            onSelect: () => context.operations.clearFilter(column),
          },
        ]
      : []),
    ...moveColumnItems(context, columns),
    SEPARATOR,
    deleteColumnsItem(context, columns),
  ];
}

/**
 * The row menu, a click on a row's number opens: inserting and deleting.
 *
 * @param rows - The rows it acts on, those selected, below the header.
 */
export function rowMenuEntries(context: TableMenuContext, rows: readonly number[]): MenuEntry[] {
  return [
    {
      label: t("csv.insertRowAbove", { count: rows.length }),
      icon: <i className="ic-arrow-up-to-line" aria-hidden="true" />,
      onSelect: () => context.operations.insertRows("above", rows),
    },
    {
      label: t("csv.insertRowBelow", { count: rows.length }),
      icon: <i className="ic-arrow-down-to-line" aria-hidden="true" />,
      onSelect: () => context.operations.insertRows("below", rows),
    },
    ...moveRowItems(context, rows),
    SEPARATOR,
    deleteRowsItem(context, rows),
  ];
}

/**
 * The right-click menu, which mirrors the others for the selection: the clipboard, inserting and
 * deleting its rows and columns, sorting and filtering by its column, and the cell bar's alignment
 * and Wrap Text. The header row has nothing above it to insert into and is never deleted.
 *
 * @param target - The rows and columns the selection touches, the active cell's column, the
 *   alignment the selection shares, and whether every column it touches wraps.
 */
export function cellMenuEntries(
  context: TableMenuContext,
  target: {
    rows: readonly number[];
    columns: readonly number[];
    column: number;
    alignment: Alignment | null;
    isWrapped: boolean;
    isFiltered: boolean;
    clipboard: readonly MenuEntry[];
  },
): MenuEntry[] {
  const { operations } = context;
  const bodyRows = target.rows.filter((row) => row > 0);
  const hasHeader = target.rows.includes(0);
  const alignItem = (align: Alignment, label: string, icon: ReactNode): MenuEntry => ({
    label,
    icon,
    selected: target.alignment === align,
    onSelect: () => operations.align(align),
  });
  return [
    ...(target.clipboard.length > 0 ? [...target.clipboard, SEPARATOR] : []),
    ...(hasHeader
      ? []
      : [
          {
            label: t("csv.insertRowAbove", { count: bodyRows.length }),
            icon: <i className="ic-arrow-up-to-line" aria-hidden="true" />,
            onSelect: () => operations.insertRows("above", bodyRows),
          },
        ]),
    {
      label: t("csv.insertRowBelow", { count: target.rows.length }),
      icon: <i className="ic-arrow-down-to-line" aria-hidden="true" />,
      onSelect: () => operations.insertRows("below", target.rows),
    },
    ...insertColumnItems(context, target.columns),
    SEPARATOR,
    ...sortItems(context, target.column),
    filterItem(context, target.column),
    ...(target.isFiltered
      ? [
          {
            label: t("commands.table.clearAllFilters"),
            icon: <i className="ic-filter-x" aria-hidden="true" />,
            onSelect: operations.clearAllFilters,
          },
        ]
      : []),
    SEPARATOR,
    alignItem("left", t("commands.table.alignLeft"), <i className="ic-text-align-start" aria-hidden="true" />),
    alignItem("center", t("commands.table.alignCenter"), <i className="ic-text-align-center" aria-hidden="true" />),
    alignItem("right", t("commands.table.alignRight"), <i className="ic-text-align-end" aria-hidden="true" />),
    {
      label: t("commands.table.wrapText"),
      checked: target.isWrapped,
      onSelect: operations.toggleWrap,
    },
    SEPARATOR,
    ...(bodyRows.length > 0 ? [deleteRowsItem(context, bodyRows)] : []),
    deleteColumnsItem(context, target.columns),
  ];
}
