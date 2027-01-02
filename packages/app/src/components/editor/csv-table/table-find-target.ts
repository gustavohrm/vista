import { createFindPattern, type FindQuery } from "../../../domain/find";
import { createReplacer } from "../../../domain/search/replace";
import { findCells, replaceInValue, writeCells, type CellPosition, type TableRows } from "../../../domain/table";
import { NO_FIND_RESULT, type FindResult, type FindTarget } from "../find-target";

/** The matches the table paints, and the one the find bar is on. */
export interface TableFindState {
  matches: readonly CellPosition[];
  /** Index into `matches`, or -1 when none is selected. */
  current: number;
}

/** What the find target needs from the table. */
export interface TableFindHost {
  /** The records as of the last edit. */
  readRows: () => TableRows;
  /** Whether the view shows a record, which it doesn't when a filter hides it. */
  isRowShown: (row: number) => boolean;
  /** Writes replaced values as one edit, which the table shows before this returns. */
  writeRows: (rows: TableRows) => void;
  /** Whether the file can be changed. */
  canReplace: () => boolean;
  /** Paints the matches. */
  paint: (state: TableFindState) => void;
  /** Scrolls a match into view, drawing it when it is outside the drawn rows and columns. */
  reveal: (cell: CellPosition) => void;
  focus: () => void;
}

/**
 * Finds text in the table's records rather than in what it draws, since the grid draws only the
 * cells in view: every match counts, and moving to one scrolls it into view. A replace changes the
 * whole value of each cell it names, header included, as one edit. A row a filter hides holds no
 * match, so the count is of the cells shown and Replace All leaves hidden rows as they are.
 */
export function createTableFindTarget(host: TableFindHost): FindTarget {
  let matches: CellPosition[] = [];
  let current = -1;
  let lastQuery: FindQuery | null = null;

  const result = (): FindResult => ({
    total: matches.length,
    current: current >= 0 ? current + 1 : null,
    invalid: false,
  });

  const select = (index: number): FindResult => {
    if (matches.length === 0) {
      current = -1;
      host.paint({ matches, current });
      return result();
    }
    current = (index + matches.length) % matches.length;
    host.paint({ matches, current });
    host.reveal(matches[current]!);
    return result();
  };

  const rescan = (pattern: RegExp) => {
    matches = findCells(host.readRows(), pattern).filter((cell) => host.isRowShown(cell.row));
  };

  const replacerFor = (query: FindQuery, replacement: string) =>
    createReplacer({
      replacement,
      pattern: query.regexp ? query.text : null,
      isMatchCase: query.caseSensitive,
      isWholeWord: query.wholeWord,
    });

  const replaceCells = (cells: readonly CellPosition[], pattern: RegExp, replacement: string) => {
    const replacer = replacerFor(lastQuery!, replacement);
    const rows = host.readRows();
    host.writeRows(
      writeCells(
        rows,
        cells.map(({ row, column }) => ({
          row,
          column,
          value: replaceInValue(rows[row]?.[column] ?? "", pattern, replacer),
        })),
      ),
    );
  };

  const target: FindTarget = {
    get canReplace() {
      return host.canReplace();
    },
    refresh: () => (lastQuery ? target.search(lastQuery) : result()),
    search: (query) => {
      const pattern = createFindPattern(query);
      const isSameQuery = lastQuery !== null && isEqualQuery(lastQuery, query);
      lastQuery = query;
      if (!pattern) {
        matches = [];
        current = -1;
        host.paint({ matches, current });
        return { ...NO_FIND_RESULT, invalid: query.text !== "" };
      }
      rescan(pattern);
      // The same query runs again after the text changes; keep the reader's place then.
      return select(isSameQuery ? Math.min(Math.max(current, 0), matches.length - 1) : 0);
    },
    findNext: () => select(current + 1),
    findPrevious: () => select(current - 1),
    replace: (replacement) => {
      const pattern = lastQuery && createFindPattern(lastQuery);
      const match = matches[current];
      if (!pattern || !match || !host.canReplace()) {
        return result();
      }
      replaceCells([match], pattern, replacement);
      rescan(pattern);
      // Matches before this one are unchanged; one its new value still holds is passed, as the raw
      // view does, so replacing `a` with `aa` moves on rather than replacing the same cell again.
      const stays = matches.some((cell) => cell.row === match.row && cell.column === match.column);
      if (matches.length === 0) {
        current = -1;
        host.paint({ matches, current });
        return result();
      }
      return select((current + (stays ? 1 : 0)) % matches.length);
    },
    replaceAll: (replacement) => {
      const pattern = lastQuery && createFindPattern(lastQuery);
      if (!pattern || matches.length === 0 || !host.canReplace()) {
        return result();
      }
      replaceCells(matches, pattern, replacement);
      rescan(pattern);
      current = -1;
      host.paint({ matches, current });
      return result();
    },
    clear: () => {
      matches = [];
      current = -1;
      lastQuery = null;
      host.paint({ matches, current });
    },
    focus: () => host.focus(),
  };
  return target;
}

function isEqualQuery(a: FindQuery, b: FindQuery): boolean {
  return (
    a.text === b.text && a.caseSensitive === b.caseSensitive && a.wholeWord === b.wholeWord && a.regexp === b.regexp
  );
}
