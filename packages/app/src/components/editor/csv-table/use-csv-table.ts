import { useCallback, useMemo, useRef, useState } from "react";

import { parseCsv, serializeCsv, type CsvDocument } from "../../../domain/csv";
import {
  clampSelection,
  columnCountOf,
  createHistory,
  recordStep,
  redoStep,
  selectCell,
  undoStep,
  type TableHistory,
  type TableRows,
  type TableSelection,
} from "../../../domain/table";

/** What one step of the table's history holds: the records, and where the selection was. */
export interface TableState {
  rows: TableRows;
  selection: TableSelection;
}

/** The table as it is edited: the file's records and selection, its history, and how it writes back. */
interface TableModel extends TableState {
  /** The text the records were read from or last written as, to tell an edit from outside. */
  text: string;
  format: Omit<CsvDocument, "rows">;
  history: TableHistory<TableState>;
}

/** An edit the table makes: the state after it, or null when it changes nothing. */
export type TableEdit = (state: TableState) => TableState | null;

/** The table's records and selection, and the functions that change them. */
export interface CsvTable extends TableState {
  columnCount: number;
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

function readModel(text: string, selection: TableSelection): TableModel {
  const { rows, ...format } = parseCsv(text);
  return {
    text,
    format,
    rows,
    selection: clampSelection(selection, { rowCount: rows.length, columnCount: columnCountOf(rows) }),
    history: createHistory(),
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
 */
export function useCsvTable(content: string, onChange: (text: string) => void): CsvTable {
  const [, setModel] = useState<TableModel | null>(null);
  // The ref is the model: handlers read and write it between renders, as the find bar's replace and
  // several edits in one event do, and the state only asks React to draw it.
  const modelRef = useRef<TableModel | null>(null);
  modelRef.current ??= readModel(content, selectCell({ row: 0, column: 0 }));
  // Only a new `content` can come from outside; the text the table wrote may reach it a render late.
  const contentRef = useRef(content);
  if (content !== contentRef.current) {
    contentRef.current = content;
    if (content !== modelRef.current.text) {
      modelRef.current = readModel(content, modelRef.current.selection);
    }
  }
  const current = modelRef.current;
  const columnCount = useMemo(() => columnCountOf(current.rows), [current.rows]);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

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
        ...after,
        text,
        history: recordStep(before.history, { rows: before.rows, selection: before.selection }),
      });
      onChangeRef.current(text);
    },
    [commit],
  );

  const travel = useCallback(
    (step: typeof undoStep) => {
      const before = modelRef.current!;
      const result = step(before.history, { rows: before.rows, selection: before.selection });
      if (!result) {
        return;
      }
      const text = serializeCsv(result.state.rows, before.format);
      commit({ ...before, ...result.state, text, history: result.history });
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
    read,
    select,
    apply,
    undo,
    redo,
  };
}
