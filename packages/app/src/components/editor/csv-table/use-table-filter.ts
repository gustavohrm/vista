import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  hiddenRowsFor,
  isFilterSet,
  type ColumnFilter,
  type LineMap,
  type LineMaps,
  type TableFilters,
  type TableRows,
} from "../../../domain/table";
import type { TableSession } from "./table-session";

/** The rows a table shows under its filters, and how its view's rows map to the file's records. */
export interface TableFilterView {
  filters: TableFilters;
  /** Whether any filter is set, which the status bar and the header's icons show. */
  isFiltered: boolean;
  /** The records shown, the header first, in order, while a filter hides any; null while none does. */
  shown: readonly number[] | null;
  /** How many rows the view shows, the header included. */
  shownCount: number;
  /** How many rows below the header the filters hide. */
  hiddenCount: number;
  isShown: (row: number) => boolean;
  /** A record's place in the view: its own, or the next shown row's when it is hidden. */
  toView: (row: number) => number;
  /** The record at a place in the view. */
  toRecord: (index: number) => number;
  /** Sets a column's filter, or clears it with null, hiding again the rows the filters now keep out. */
  setFilter: (column: number, filter: ColumnFilter | null) => void;
  clearAll: () => void;
  /** Moves the filters and the hidden rows with the rows and columns an edit moved. */
  follow: (lines: LineMaps) => void;
}

export interface TableFilterState {
  filters: TableFilters;
  hidden: ReadonlySet<number>;
  /** The table's revision the hidden rows were found for. */
  revision: number;
}

const NO_FILTERS: TableFilters = new Map();
const NONE_HIDDEN: ReadonlySet<number> = new Set();

function remapSet(set: ReadonlySet<number>, map: LineMap | undefined): ReadonlySet<number> {
  if (!map) {
    return set;
  }
  const next = new Set<number>();
  for (const index of set) {
    const to = index < map.length ? map[index]! : index;
    if (to >= 0) {
      next.add(to);
    }
  }
  return next;
}

function remapFilters(filters: TableFilters, map: LineMap | undefined): TableFilters {
  if (!map) {
    return filters;
  }
  const next = new Map<number, ColumnFilter>();
  for (const [column, filter] of filters) {
    const to = column < map.length ? map[column]! : column;
    if (to >= 0) {
      next.set(to, filter);
    }
  }
  return next;
}

/**
 * Holds a table's filters, which hide rows in the view and never change the file. The rows hidden
 * are found when a filter changes, or when the file is read again from outside, and then follow the
 * edits made in the table: a row added, or edited so it no longer matches, stays shown until the
 * filter changes, as the CSV table spec has it. Filters last while the tab is open.
 *
 * @param rows - The table's records.
 * @param options - `revision` is the table's, which changes when the file is read again from outside;
 *   `session` holds the filters between one showing of the tab's table and the next.
 */
export function useTableFilter(
  rows: TableRows,
  { revision, session }: { revision: number; session: TableSession },
): TableFilterView {
  const [state, setState] = useState<TableFilterState>(
    () => session.filter ?? { filters: NO_FILTERS, hidden: NONE_HIDDEN, revision },
  );
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  let current = state;
  if (state.revision !== revision) {
    // The rows may no longer be where the hidden ones were, so they are found again.
    current = {
      filters: state.filters,
      hidden: state.filters.size > 0 ? hiddenRowsFor(rows, state.filters) : NONE_HIDDEN,
      revision,
    };
    setState(current);
  }
  const { filters, hidden } = current;
  useEffect(() => {
    session.filter = current;
  }, [session, current]);

  const setFilter = useCallback(
    (column: number, filter: ColumnFilter | null) =>
      setState((previous) => {
        const next = new Map(previous.filters);
        if (filter && isFilterSet(filter)) {
          next.set(column, filter);
        } else {
          next.delete(column);
        }
        return {
          ...previous,
          filters: next,
          hidden: next.size > 0 ? hiddenRowsFor(rowsRef.current, next) : NONE_HIDDEN,
        };
      }),
    [],
  );

  const clearAll = useCallback(
    () => setState((previous) => ({ ...previous, filters: NO_FILTERS, hidden: NONE_HIDDEN })),
    [],
  );

  const follow = useCallback(
    (lines: LineMaps) =>
      setState((previous) => ({
        ...previous,
        filters: remapFilters(previous.filters, lines.columns),
        hidden: remapSet(previous.hidden, lines.rows),
      })),
    [],
  );

  const rowCount = rows.length;
  const view = useMemo(() => {
    const visible = [...hidden].some((row) => row < rowCount);
    if (!visible) {
      return {
        shown: null,
        shownCount: rowCount,
        hiddenCount: 0,
        isShown: () => true,
        toView: (row: number) => row,
        toRecord: (index: number) => index,
      };
    }
    const shown: number[] = [];
    const places = new Int32Array(rowCount);
    for (let row = 0; row < rowCount; row++) {
      places[row] = shown.length;
      if (row === 0 || !hidden.has(row)) {
        shown.push(row);
      }
    }
    return {
      shown,
      shownCount: shown.length,
      hiddenCount: rowCount - shown.length,
      isShown: (row: number) => row === 0 || !hidden.has(row),
      // A hidden record's place is the next shown row's, or the last one's after them all.
      toView: (row: number) => Math.min(places[Math.min(Math.max(row, 0), rowCount - 1)]!, shown.length - 1),
      toRecord: (index: number) => shown[Math.min(Math.max(index, 0), shown.length - 1)]!,
    };
  }, [hidden, rowCount]);

  return {
    filters,
    isFiltered: filters.size > 0,
    ...view,
    setFilter,
    clearAll,
    follow,
  };
}
