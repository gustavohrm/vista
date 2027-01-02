import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { parseCsv, serializeCsv, type CsvDocument } from "../../../domain/csv";
import {
  clampSelection,
  columnCountOf,
  createHistory,
  invertLineMap,
  recordStep,
  redoStep,
  selectCell,
  undoStep,
  type LineMaps,
  type TableHistory,
  type TableRows,
  type TableSelection,
} from "../../../domain/table";
import type { TableSession } from "./table-session";

/** What one step of the table's history holds: the records, and where the selection was. */
export interface TableState {
  rows: TableRows;
  selection: TableSelection;
  /** How the edit that led to this state moved rows and columns, when it moved any. */
  lines?: LineMaps;
}

/** The table as it is edited: the file's records and selection, its history, and how it writes back. */
export interface TableModel extends TableState {
  /** The text the records were read from or last written as, to tell an edit from outside. */
  text: string;
  format: Omit<CsvDocument, "rows">;
  history: TableHistory<TableState>;
  revision: number;
}

/** An edit the table makes: the state after it, or null when it changes nothing. */
export type TableEdit = (state: TableState) => TableState | null;

/** The table's records and selection, and the functions that change them. */
export interface CsvTable extends TableState {
  columnCount: number;
  /** How the file writes its fields and records, such as its separator. */
  format: Omit<CsvDocument, "rows">;
  /** Counts each time the records are read again from outside, from the raw view or the disk. */
  revision: number;
  /** The state as of the last edit, for handlers that run between renders, such as the find bar's replace. */
  read: () => TableState;
  /** Moves the selection, which is not an edit and makes no step in the history. */
  select: (selection: TableSelection) => void;
  /**
   * Makes an edit as one step of the history and writes the file. An edit whose records come back
   * the same makes no step and writes nothing, though its selection still applies.
   */
  apply: (edit: TableEdit) => void;
  undo: () => void;
  redo: () => void;
}

function readModel(text: string, selection: TableSelection, revision: number): TableModel {
  const { rows, ...format } = parseCsv(text);
  return {
    text,
    format,
    rows,
    selection: clampSelection(selection, { rowCount: rows.length, columnCount: columnCountOf(rows) }),
    history: createHistory(),
    revision,
  };
}

/** The lines' moves that take the table from `state` back to `before`, the state its edit started from. */
function invertLines(state: TableState, before: TableState): LineMaps | undefined {
  const { lines } = state;
  if (!lines) {
    return undefined;
  }
  return {
    ...(lines.rows && { rows: invertLineMap(lines.rows, before.rows.length) }),
    ...(lines.columns && { columns: invertLineMap(lines.columns, columnCountOf(before.rows)) }),
  };
}

/**
 * Holds a CSV file's records as the table edits them, parsed once rather than on every render. An
 * edit writes the file back through `serializeCsv`, keeping its separator and line breaks. Text that
 * arrives from outside, from the raw view or the disk, is read again and clears the history, since
 * the rows it remembers may no longer be where it left them.
 *
 * @param content - The file's text.
 * @param onChange - Receives the file's new text after each edit.
 * @param options - `onLinesMoved` receives how an edit, an undo, or a redo moved rows and columns, so
 *   what the view keeps about them, such as their alignment, follows them; `session` holds the
 *   selection and history between one showing of the tab's table and the next.
 */
export function useCsvTable(
  content: string,
  onChange: (text: string) => void,
  options: { onLinesMoved?: (lines: LineMaps) => void; session: TableSession },
): CsvTable {
  const { onLinesMoved, session } = options;
  const [, setModel] = useState<TableModel | null>(null);
  // The ref is the model: handlers read and write it between renders, as the find bar's replace and
  // several edits in one event do, and the state only asks React to draw it.
  const modelRef = useRef<TableModel | null>(null);
  modelRef.current ??= session.model ?? readModel(content, selectCell({ row: 0, column: 0 }), 0);
  // Only a new `content` can come from outside; the text the table wrote may reach it a render late.
  const contentRef = useRef(modelRef.current.text);
  if (content !== contentRef.current) {
    contentRef.current = content;
    if (content !== modelRef.current.text) {
      modelRef.current = readModel(content, modelRef.current.selection, modelRef.current.revision + 1);
    }
  }
  const current = modelRef.current;
  useEffect(() => {
    session.model = current;
  }, [session, current]);
  const columnCount = useMemo(() => columnCountOf(current.rows), [current.rows]);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onLinesMovedRef = useRef(onLinesMoved);
  onLinesMovedRef.current = onLinesMoved;

  const commit = useCallback((next: TableModel) => {
    modelRef.current = next;
    setModel(next);
  }, []);

  const apply = useCallback(
    (edit: TableEdit) => {
      const before = modelRef.current!;
      const after = edit({ rows: before.rows, selection: before.selection });
      if (!after) {
        return;
      }
      if (after.rows === before.rows) {
        commit({ ...before, selection: after.selection });
        return;
      }
      const text = serializeCsv(after.rows, before.format);
      commit({
        ...before,
        rows: after.rows,
        selection: after.selection,
        lines: after.lines,
        text,
        history: recordStep(before.history, { rows: before.rows, selection: before.selection, lines: before.lines }),
      });
      if (after.lines) {
        onLinesMovedRef.current?.(after.lines);
      }
      onChangeRef.current(text);
    },
    [commit],
  );

  const travel = useCallback(
    (step: typeof undoStep) => {
      const before = modelRef.current!;
      const current: TableState = { rows: before.rows, selection: before.selection, lines: before.lines };
      const result = step(before.history, current);
      if (!result) {
        return;
      }
      const text = serializeCsv(result.state.rows, before.format);
      const { rows, selection, lines } = result.state;
      commit({ ...before, rows, selection, lines, text, history: result.history });
      // Undo takes back the moves of the edit it undoes; redo makes those of the edit it redoes.
      const moved = step === undoStep ? invertLines(current, result.state) : lines;
      if (moved) {
        onLinesMovedRef.current?.(moved);
      }
      onChangeRef.current(text);
    },
    [commit],
  );

  const select = useCallback((selection: TableSelection) => commit({ ...modelRef.current!, selection }), [commit]);
  const undo = useCallback(() => travel(undoStep), [travel]);
  const redo = useCallback(() => travel(redoStep), [travel]);
  const read = useCallback((): TableState => modelRef.current!, []);

  return {
    rows: current.rows,
    selection: current.selection,
    columnCount,
    format: current.format,
    revision: current.revision,
    read,
    select,
    apply,
    undo,
    redo,
  };
}
