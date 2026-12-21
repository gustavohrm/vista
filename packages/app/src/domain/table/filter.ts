import type { TableRows } from "./edits";

/** The most distinct values the filter panel lists, each with its checkbox. */
export const MAX_FILTER_VALUES = 1000;

/** One column's filter: text its values must contain, ignoring case, and the values unchecked. */
export interface ColumnFilter {
  contains: string;
  hidden: ReadonlySet<string>;
}

/** The table's filters, by column. */
export type TableFilters = ReadonlyMap<number, ColumnFilter>;

/** Whether a filter keeps out any row: it has text, or a value unchecked. */
export function isFilterSet(filter: ColumnFilter): boolean {
  return filter.contains !== "" || filter.hidden.size > 0;
}

/**
 * The rows below the header the filters hide: those whose value in a filtered column doesn't contain
 * the filter's text, ignoring case, or is unchecked.
 *
 * @returns The hidden rows' indexes, in order.
 */
export function hiddenRowsFor(rows: TableRows, filters: TableFilters): Set<number> {
  const active = [...filters].filter(([, filter]) => isFilterSet(filter));
  const needles = active.map(([column, filter]) => ({ column, filter, needle: filter.contains.toLocaleLowerCase() }));
  const hidden = new Set<number>();
  for (let row = 1; row < rows.length; row++) {
    const record = rows[row]!;
    const isKept = needles.every(({ column, filter, needle }) => {
      const value = record[column] ?? "";
      return !filter.hidden.has(value) && (needle === "" || value.toLocaleLowerCase().includes(needle));
    });
    if (!isKept) {
      hidden.add(row);
    }
  }
  return hidden;
}

/**
 * A column's distinct values below the header, for the filter panel's list: the first `limit` found,
 * in `compareText`'s order, the empty value last.
 *
 * @returns The values, and whether they are all the column holds.
 */
export function distinctValues(
  rows: TableRows,
  options: { column: number; compareText: (a: string, b: string) => number; limit?: number },
): { values: string[]; isComplete: boolean } {
  const limit = options.limit ?? MAX_FILTER_VALUES;
  const found = new Set<string>();
  let isComplete = true;
  for (let row = 1; row < rows.length; row++) {
    const value = rows[row]![options.column] ?? "";
    if (found.has(value)) {
      continue;
    }
    if (found.size === limit) {
      isComplete = false;
      break;
    }
    found.add(value);
  }
  const values = [...found].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : options.compareText(a, b)));
  return { values, isComplete };
}
