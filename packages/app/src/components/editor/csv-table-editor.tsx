import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";

import { registerEditingHandler, type EditingAction } from "../../commands/editing";
import {
  addCellToSelection,
  addColumn,
  addLinesToSelection,
  addRow,
  clearCells,
  columnLefts,
  copySelection,
  extendSelection,
  moveCell,
  moveRow,
  parseClipboard,
  pasteValues,
  rangeBounds,
  resolveGridKey,
  revealCell,
  selectAll,
  selectCell,
  selectColumns,
  selectRows,
  setCell,
  visibleWindow,
  type CellPosition,
  type ClipboardContent,
  type GridLayout,
  type GridMotion,
  type GridViewport,
  type TableSelection,
} from "../../domain/table";
import { t } from "../../i18n";
import { useReducedMotion } from "../../theme/appearance";
import { useReorderDrag } from "../use-reorder-drag";
import { CellBar } from "./csv-table/cell-bar";
import { useCellTooltip } from "./csv-table/cell-tooltip";
import { COLUMN_WIDTH_PX, GridRow, gridCellId, ROW_HEIGHT_PX, ROW_NUMBER_WIDTH_PX } from "./csv-table/grid-row";
import { insertLineBreak } from "./csv-table/line-break";
import { readClipboardCells, writeCellsToClipboard } from "./csv-table/table-clipboard";
import { createTableFindTarget, type TableFindState } from "./csv-table/table-find-target";
import { useCsvTable } from "./csv-table/use-csv-table";
import type { FindTarget } from "./find-target";

/** The width of the end of the header that holds Add column, in pixels. */
const ADD_COLUMN_WIDTH_PX = 36;
/** How many rows and columns the grid draws beyond each edge of the view, so a scroll shows drawn cells. */
const OVERSCAN = { rows: 8, columns: 3 } as const;
/** The view's size before it is measured, and where nothing measures it, such as jsdom. */
const UNMEASURED_VIEWPORT = { width: 1280, height: 800 } as const;
/** Body rows run down the table; each row carries its record index. */
const ROW_DRAG_OPTIONS = { axis: "y", itemAttribute: "data-row-key" } as const;

interface CsvTableEditorProps {
  /** Raw CSV string content. */
  content: string;
  /** Callback fired whenever a cell or structure edit changes the CSV text. */
  onChange: (newContent: string) => void;
  /** Set to the table's find target while it is shown, so the find bar searches every record. */
  findTargetRef?: RefObject<FindTarget | null>;
}

/** A cell being edited: in the cell itself or in the cell bar, and the value it had before. */
interface CellEdit {
  cell: CellPosition;
  value: string;
  original: string;
  source: "cell" | "bar";
}

const cellKey = (cell: CellPosition) => `${cell.row}:${cell.column}`;

function parseCellKey(key: string | undefined): CellPosition | null {
  const [row, column] = key?.split(":").map(Number) ?? [];
  return row === undefined || column === undefined || Number.isNaN(row) || Number.isNaN(column)
    ? null
    : { row, column };
}

/** The integers from `from` to `to`, and `extra` where it lies outside them, in order. */
function drawnIndexes(from: number, to: number, extra: readonly number[]): number[] {
  const indexes: number[] = [];
  for (let index = from; index <= to; index++) {
    indexes.push(index);
  }
  for (const index of extra) {
    if (index >= 0 && (index < from || index > to) && !indexes.includes(index)) {
      indexes.push(index);
    }
  }
  return indexes.sort((a, b) => a - b);
}

/**
 * The table view of a CSV file, a grid that works like a spreadsheet's while the file stays plain
 * CSV, as the CSV table spec defines. It draws only the rows and columns in view, so its cost follows
 * the window. The first record is the header, edited like any cell, and the header and the row
 * numbers stay in view. The grid takes focus as one control, at its active cell; the cell bar above
 * it shows and edits the active cell's whole value. A row moves by dragging its number, or with
 * Shift+Up and Shift+Down while its number has focus; the header stays first.
 *
 * @param props - CsvTableEditor properties.
 * @returns Tabular CSV editing interface.
 */
export function CsvTableEditor({ content, onChange, findTargetRef }: CsvTableEditorProps) {
  const table = useCsvTable(content, onChange);
  const { rows, selection, columnCount } = table;
  const rowCount = rows.length;
  const gridId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [edit, setEdit] = useState<CellEdit | null>(null);
  const editRef = useRef(edit);
  editRef.current = edit;
  const [found, setFound] = useState<TableFindState>({ matches: [], current: -1 });
  const [viewport, setViewport] = useState<GridViewport>({ scrollTop: 0, scrollLeft: 0, ...UNMEASURED_VIEWPORT });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const tooltip = useCellTooltip();
  const isReducedMotion = useReducedMotion();

  const layout = useMemo<GridLayout>(
    () => ({
      headerHeight: ROW_HEIGHT_PX,
      rowHeight: ROW_HEIGHT_PX,
      rowNumberWidth: ROW_NUMBER_WIDTH_PX,
      columnLefts: columnLefts(Array.from({ length: columnCount }, () => COLUMN_WIDTH_PX)),
    }),
    [columnCount],
  );
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const gridWidth = ROW_NUMBER_WIDTH_PX + (layout.columnLefts.at(-1) ?? 0);
  const gridHeight = ROW_HEIGHT_PX * rowCount;

  // The view's size, measured before the first paint and again whenever it changes.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return undefined;
    }
    const measure = () => {
      if (scroller.clientWidth > 0 && scroller.clientHeight > 0) {
        setViewport((previous) =>
          previous.width === scroller.clientWidth && previous.height === scroller.clientHeight
            ? previous
            : { ...previous, width: scroller.clientWidth, height: scroller.clientHeight },
        );
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const scrollFrameRef = useRef(0);
  const handleScroll = () => {
    tooltip.hide();
    if (scrollFrameRef.current) {
      return;
    }
    // One render per frame, however many scroll events the frame brings.
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = 0;
      const scroller = scrollRef.current;
      if (scroller) {
        setViewport((previous) => ({ ...previous, scrollTop: scroller.scrollTop, scrollLeft: scroller.scrollLeft }));
      }
    });
  };
  useEffect(() => () => cancelAnimationFrame(scrollFrameRef.current), []);

  /** Scrolls a cell into view, drawing at once the rows and columns it brings into view. */
  const reveal = useCallback((cell: CellPosition) => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return;
    }
    const next = revealCell(cell, viewportRef.current, layoutRef.current);
    if (next.scrollTop === viewportRef.current.scrollTop && next.scrollLeft === viewportRef.current.scrollLeft) {
      return;
    }
    scroller.scrollTop = next.scrollTop;
    scroller.scrollLeft = next.scrollLeft;
    const scrolled = { ...viewportRef.current, scrollTop: scroller.scrollTop, scrollLeft: scroller.scrollLeft };
    viewportRef.current = scrolled;
    setViewport(scrolled);
  }, []);

  const focusGrid = useCallback(() => gridRef.current?.focus({ preventScroll: true }), []);

  // Editing

  const startEdit = useCallback(
    (options: { cell: CellPosition; value?: string; source: CellEdit["source"] }) => {
      const original = table.read().rows[options.cell.row]?.[options.cell.column] ?? "";
      setEdit({ cell: options.cell, value: options.value ?? original, original, source: options.source });
      if (options.source === "cell") {
        reveal(options.cell);
      }
    },
    [reveal, table],
  );

  /** Writes the value being edited, as one step of the history, and ends the edit. */
  const commitEdit = useCallback(() => {
    const current = editRef.current;
    if (!current) {
      return;
    }
    editRef.current = null;
    setEdit(null);
    if (current.value !== current.original) {
      table.apply((state) => ({
        rows: setCell(state.rows, { ...current.cell, value: current.value }),
        selection: state.selection,
      }));
    }
  }, [table]);

  const cancelEdit = useCallback(() => {
    editRef.current = null;
    setEdit(null);
  }, []);

  // The editor takes focus as it opens, with the cursor at the end of the value.
  const editingSource = edit?.source;
  const editingKey = edit ? cellKey(edit.cell) : null;
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (editingSource === "cell" && editor) {
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }
  }, [editingSource, editingKey]);

  // Selection and movement

  const bounds = useMemo(() => ({ rowCount, columnCount }), [rowCount, columnCount]);
  const pageRows = Math.max(Math.floor((viewport.height - ROW_HEIGHT_PX) / ROW_HEIGHT_PX), 1);

  const move = useCallback(
    (motion: GridMotion, isExtending: boolean) => {
      const state = table.read();
      const motionTable = { rows: state.rows, columnCount, pageRows };
      if (isExtending) {
        const from = state.selection.ranges.at(-1)?.focus ?? state.selection.active;
        const focus = moveCell(from, motion, motionTable);
        table.select(extendSelection(state.selection, focus));
        reveal(focus);
        return;
      }
      const to = moveCell(state.selection.active, motion, motionTable);
      table.select(selectCell(to));
      reveal(to);
    },
    [columnCount, pageRows, reveal, table],
  );

  // Clipboard and history

  const copy = useCallback(() => copySelection(table.read().rows, table.read().selection), [table]);

  const clearSelection = useCallback(
    () => table.apply((state) => ({ rows: clearCells(state.rows, state.selection), selection: state.selection })),
    [table],
  );

  const paste = useCallback(
    (content: ClipboardContent) => {
      const values = parseClipboard(content);
      table.apply((state) => pasteValues(state.rows, state.selection, values));
    },
    [table],
  );

  /** Whether focus is the grid's: on the grid, or on a row's number inside it. */
  const hasGridFocus = useCallback(() => {
    const focused = document.activeElement;
    const grid = gridRef.current;
    return (
      !!grid && (focused === grid || (grid.contains(focused) && focused?.hasAttribute("data-row-handle") === true))
    );
  }, []);

  // The keys go through the clipboard events, which need no permission, wherever focus is in the grid.
  useEffect(() => {
    const handleCopy = (event: ClipboardEvent) => {
      if (!hasGridFocus() || !event.clipboardData) {
        return;
      }
      event.preventDefault();
      const copied = copy();
      event.clipboardData.setData("text/plain", copied.text);
      event.clipboardData.setData("text/html", copied.html);
      if (event.type === "cut") {
        clearSelection();
      }
    };
    const handlePaste = (event: ClipboardEvent) => {
      if (!hasGridFocus() || !event.clipboardData) {
        return;
      }
      event.preventDefault();
      paste({
        text: event.clipboardData.getData("text/plain"),
        html: event.clipboardData.getData("text/html") || undefined,
      });
    };
    document.addEventListener("copy", handleCopy);
    document.addEventListener("cut", handleCopy);
    document.addEventListener("paste", handlePaste);
    return () => {
      document.removeEventListener("copy", handleCopy);
      document.removeEventListener("cut", handleCopy);
      document.removeEventListener("paste", handlePaste);
    };
  }, [clearSelection, copy, hasGridFocus, paste]);

  // The Edit menu and the palette reach the grid through its own handler while it has focus.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) {
      return undefined;
    }
    const run = async (action: EditingAction): Promise<boolean> => {
      switch (action) {
        case "undo":
          table.undo();
          return true;
        case "redo":
          table.redo();
          return true;
        case "selectAll":
          table.select(selectAll(table.read().selection.active, bounds));
          return true;
        case "copy":
        case "cut": {
          const isWritten = await writeCellsToClipboard(copy());
          if (isWritten && action === "cut") {
            clearSelection();
          }
          return true;
        }
        case "paste": {
          const clipboard = await readClipboardCells();
          if (!clipboard) {
            return false;
          }
          paste(clipboard);
          return true;
        }
      }
    };
    return registerEditingHandler(grid, run);
  }, [bounds, clearSelection, copy, paste, table]);

  // Find

  const latestRef = useRef({ table, reveal, focusGrid });
  latestRef.current = { table, reveal, focusGrid };
  // Set before any effect runs, so an open find bar searches the table as soon as it shows.
  useLayoutEffect(() => {
    if (!findTargetRef) {
      return undefined;
    }
    const target = createTableFindTarget({
      readRows: () => latestRef.current.table.read().rows,
      // The find bar looks for matches again right after, so the table shows the new values first.
      writeRows: (nextRows) =>
        flushSync(() => latestRef.current.table.apply((state) => ({ rows: nextRows, selection: state.selection }))),
      canReplace: () => true,
      paint: setFound,
      reveal: (cell) => latestRef.current.reveal(cell),
      focus: () => latestRef.current.focusGrid(),
    });
    findTargetRef.current = target;
    return () => {
      if (findTargetRef.current === target) {
        findTargetRef.current = null;
      }
    };
  }, [findTargetRef]);

  const foundKeys = useMemo(() => new Set(found.matches.map(cellKey)), [found.matches]);
  const currentMatch = found.matches[found.current];
  const currentMatchKey = currentMatch ? cellKey(currentMatch) : null;

  // Rows

  // Set when a row is moved from the keyboard, so its number takes focus again in its new place.
  const movedRowRef = useRef<number | null>(null);

  const applyRowMove = useCallback(
    (from: number, to: number) => {
      const target = Math.min(Math.max(to, 1), table.read().rows.length - 1);
      table.apply((state) => {
        const next = moveRow(state.rows, { from, to: target });
        return next === state.rows ? null : { rows: next, selection: selectRows({ from: target, to: target }, bounds) };
      });
      return target !== from && from >= 1;
    },
    [bounds, table],
  );

  const { drag, startDrag } = useReorderDrag(
    scrollRef,
    (key, _toIndex, toKey) => applyRowMove(Number(key), Number(toKey)),
    isReducedMotion,
    ROW_DRAG_OPTIONS,
  );

  useEffect(() => {
    const moved = movedRowRef.current;
    if (moved !== null) {
      movedRowRef.current = null;
      gridRef.current?.querySelector<HTMLElement>(`[data-row-key="${moved}"] [data-row-handle]`)?.focus();
    }
  }, [rows]);

  const handleAddRow = () => {
    commitEdit();
    table.apply((state) => {
      const next = addRow(state.rows);
      return { rows: next, selection: selectCell({ row: next.length - 1, column: state.selection.active.column }) };
    });
    reveal({ row: table.read().rows.length - 1, column: table.read().selection.active.column });
  };

  const handleAddColumn = () => {
    commitEdit();
    table.apply((state) => {
      const next = addColumn(state.rows);
      return { rows: next, selection: selectCell({ row: 0, column: next[0]!.length - 1 }) };
    });
  };

  // Keys

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target !== gridRef.current && !target.hasAttribute("data-row-handle")) {
      return;
    }
    tooltip.hide();
    if (target.hasAttribute("data-row-handle") && event.shiftKey && /^Arrow(Up|Down)$/.test(event.key)) {
      // Moves the row one place, stopping at the ends of the table.
      event.preventDefault();
      const rowIndex = Number(target.closest<HTMLElement>("[data-row]")?.dataset.row);
      const to = rowIndex + (event.key === "ArrowDown" ? 1 : -1);
      if (to >= 1 && to < table.read().rows.length && applyRowMove(rowIndex, to)) {
        movedRowRef.current = to;
      }
      return;
    }
    const action = resolveGridKey(event);
    if (!action) {
      return;
    }
    event.preventDefault();
    if (target !== gridRef.current) {
      focusGrid();
    }
    const { active } = table.read().selection;
    switch (action.kind) {
      case "move":
        move(action.motion, action.isExtending);
        break;
      case "selectAll":
        table.select(selectAll(active, bounds));
        break;
      case "edit":
        startEdit({ cell: active, source: "cell" });
        break;
      case "type":
        startEdit({ cell: active, value: event.key, source: "cell" });
        break;
      case "clear":
        clearSelection();
        break;
      case "collapse":
        table.select(selectCell(active));
        break;
      case "undo":
        table.undo();
        break;
      case "redo":
        table.redo();
        break;
      case "focusBar":
        barRef.current?.focus();
        break;
    }
  };

  const finishEditAndMove = (motion: GridMotion) => {
    commitEdit();
    move(motion, false);
    focusGrid();
  };

  const handleEditorKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && event.altKey) {
      event.preventDefault();
      const value = insertLineBreak(event.currentTarget);
      setEdit((current) => current && { ...current, value });
    } else if (event.key === "Enter") {
      event.preventDefault();
      finishEditAndMove(event.shiftKey ? "up" : "down");
    } else if (event.key === "Tab") {
      event.preventDefault();
      finishEditAndMove(event.shiftKey ? "previous" : "next");
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
      focusGrid();
    } else if (event.key === "F6" && !event.shiftKey) {
      event.preventDefault();
      setEdit((current) => current && { ...current, source: "bar" });
      barRef.current?.focus();
    } else if (
      (event.ctrlKey || event.metaKey) &&
      !/^(a|c|v|x|z|y|Arrow.*|Home|End|Backspace|Delete)$/i.test(event.key)
    ) {
      // A command such as Save runs on the file as it is once this key's handlers return, so the
      // value is written, and drawn, first.
      flushSync(commitEdit);
    }
  };

  const handleEditorBlur = (to: Element | null) => {
    // Moving to the cell bar keeps the edit going there.
    if (to && to === barRef.current) {
      setEdit((current) => current && { ...current, source: "bar" });
      return;
    }
    commitEdit();
  };

  // Pointer

  // A drag across cells or headers extends the selection from where it started.
  const pointerDragRef = useRef<"cells" | "columns" | null>(null);
  useEffect(() => {
    const end = () => {
      pointerDragRef.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    tooltip.hide();
    const element = event.target as HTMLElement;
    if (event.button !== 0 || element.closest("textarea")) {
      return;
    }
    const handle = element.closest<HTMLElement>("[data-row-handle]");
    if (handle) {
      commitEdit();
      const row = Number(handle.closest<HTMLElement>("[data-row]")?.dataset.row);
      const state = table.read();
      const isAdding = event.ctrlKey || event.metaKey;
      table.select(
        event.shiftKey
          ? selectRows({ from: state.selection.active.row, to: row }, bounds)
          : isAdding
            ? addLinesToSelection(state.selection, { axis: "row", index: row }, bounds)
            : selectRows({ from: row, to: row }, bounds),
      );
      startDrag(String(row), event);
      return;
    }
    const cell = parseCellKey(element.closest<HTMLElement>("[data-cell]")?.dataset.cell);
    if (!cell) {
      return;
    }
    event.preventDefault();
    commitEdit();
    focusGrid();
    const state = table.read();
    const isAdding = event.ctrlKey || event.metaKey;
    let next: TableSelection;
    if (cell.row === 0) {
      // A column's header selects the column, its name the active cell, so typing still renames it.
      const anchor = state.selection.ranges.at(-1)?.anchor.column ?? cell.column;
      next = event.shiftKey
        ? { ...selectColumns({ from: anchor, to: cell.column }, bounds), active: state.selection.active }
        : isAdding
          ? addLinesToSelection(state.selection, { axis: "column", index: cell.column }, bounds)
          : selectColumns({ from: cell.column, to: cell.column }, bounds);
      pointerDragRef.current = "columns";
    } else {
      next = event.shiftKey
        ? extendSelection(state.selection, cell)
        : isAdding
          ? addCellToSelection(state.selection, cell)
          : selectCell(cell);
      pointerDragRef.current = "cells";
    }
    table.select(next);
  };

  const handlePointerOver = (event: PointerEvent<HTMLDivElement>) => {
    const element = (event.target as HTMLElement).closest<HTMLElement>("[data-cell]");
    const cell = parseCellKey(element?.dataset.cell);
    if (!cell || !element) {
      return;
    }
    const state = table.read();
    const value = state.rows[cell.row]?.[cell.column] ?? "";
    if (!pointerDragRef.current) {
      if (editRef.current?.cell.row !== cell.row || editRef.current.cell.column !== cell.column) {
        tooltip.rest(element.querySelector<HTMLElement>("[data-cell-text]") ?? element, value);
      }
      return;
    }
    const last = state.selection.ranges.at(-1);
    if (pointerDragRef.current === "columns") {
      const from = last?.anchor.column ?? cell.column;
      table.select({
        ...selectColumns({ from, to: cell.column }, bounds),
        ranges: [...state.selection.ranges.slice(0, -1), ...selectColumns({ from, to: cell.column }, bounds).ranges],
      });
    } else if (cell.row > 0) {
      table.select(extendSelection(state.selection, cell));
    }
  };

  const handleDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    const cell = parseCellKey((event.target as HTMLElement).closest<HTMLElement>("[data-cell]")?.dataset.cell);
    if (cell) {
      table.select(selectCell(cell));
      startEdit({ cell, source: "cell" });
    }
  };

  // Drawing

  const drawn = visibleWindow({ viewport, rowCount, layout, overscan: OVERSCAN });
  const { active } = selection;
  const editedCell = edit?.source === "cell" ? edit.cell : null;
  // The active cell, the one edited, and the row dragged stay drawn when they scroll out of view, so
  // focus and the drag stay with them.
  const extraRows = [active.row, editedCell?.row ?? -1, drag ? Number(drag.key) : -1].filter((row) => row >= 1);
  const bodyRows = drawnIndexes(drawn.firstRow, drawn.lastRow, extraRows);
  // Kept while the drawn columns stay the same, so a vertical scroll draws only the rows it brings in.
  const columnsKey = drawnIndexes(drawn.firstColumn, drawn.lastColumn, [
    active.column,
    editedCell?.column ?? -1,
  ]).join();
  const columns = useMemo(() => columnsKey.split(",").map(Number), [columnsKey]);
  const touchedColumns = useMemo(() => {
    const touched = new Set<number>();
    for (const range of selection.ranges) {
      const { left, right } = rangeBounds(range);
      for (const column of columns) {
        if (column >= left && column <= right) {
          touched.add(column);
        }
      }
    }
    return touched;
  }, [columns, selection]);
  const touchesRow = (row: number) =>
    selection.ranges.some((range) => {
      const { top, bottom } = rangeBounds(range);
      return row >= top && row <= bottom;
    });
  const isActiveDrawn = active.row === 0 || bodyRows.includes(active.row);
  const columnName = (column: number) => rows[0]?.[column]?.trim() || t("csv.column", { column: column + 1 });
  const activeValue = rows[active.row]?.[active.column] ?? "";
  const location =
    active.row === 0
      ? t("csv.headerLocation", { column: columnName(active.column) })
      : t("csv.location", { column: columnName(active.column), row: active.row });

  const cellEditor = edit && editedCell && (
    <textarea
      ref={editorRef}
      value={edit.value}
      spellCheck={false}
      aria-label={location}
      onChange={(event) => {
        const nextValue = event.target.value;
        setEdit((current) => current && { ...current, value: nextValue });
      }}
      onKeyDown={handleEditorKeyDown}
      onBlur={(event) => handleEditorBlur(event.relatedTarget as Element | null)}
      className="bg-frame text-text absolute inset-0 z-10 resize-none px-2 py-1.5 text-[13px] leading-5 outline-none"
    />
  );

  /** The props every drawn row shares, which change only with the table, the selection, or find. */
  const rowProps = (row: number) => ({
    row,
    values: rows[row] ?? [],
    columns,
    columnLefts: layout.columnLefts,
    width: gridWidth,
    gridId,
    selection,
    activeColumn: active.row === row ? active.column : -1,
    isTouched: row > 0 && touchesRow(row),
    foundKeys,
    currentMatchKey,
    ...(editedCell?.row === row ? { editor: cellEditor, editorColumn: editedCell.column } : {}),
  });

  return (
    <div className="csv-table text-text flex h-full w-full flex-col">
      <CellBar
        location={location}
        value={edit ? edit.value : activeValue}
        fieldRef={barRef}
        onInput={(value) =>
          setEdit((current) =>
            current
              ? { ...current, value, source: "bar" }
              : { cell: active, value, original: activeValue, source: "bar" },
          )
        }
        onCommit={() => {
          commitEdit();
          focusGrid();
        }}
        onCancel={() => {
          cancelEdit();
          focusGrid();
        }}
        onLeave={focusGrid}
        onBlur={(to) => {
          if (to !== editorRef.current) {
            commitEdit();
          }
        }}
      />
      {/* No top padding: the cell bar above already leaves 6px, the same as the 6px at the frame's edges. */}
      <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-auto px-1.5 pb-3">
        <div
          className="relative"
          style={{ width: gridWidth + ADD_COLUMN_WIDTH_PX, height: gridHeight + ROW_HEIGHT_PX + 4 }}
        >
          {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the grid is one focusable control, as the ARIA grid pattern has it; its cells are reached through its keys */}
          <div
            ref={gridRef}
            role="grid"
            tabIndex={0}
            aria-label={t("csv.grid")}
            aria-rowcount={rowCount}
            aria-colcount={columnCount + 1}
            aria-multiselectable
            aria-activedescendant={isActiveDrawn && !edit ? gridCellId(gridId, active.row, active.column) : undefined}
            onKeyDown={handleGridKeyDown}
            onPointerDown={handlePointerDown}
            onPointerOver={handlePointerOver}
            onPointerLeave={tooltip.hide}
            onDoubleClick={handleDoubleClick}
            className="csv-grid border-line absolute top-0 left-0 rounded-md border-t border-l text-[13px] outline-none select-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
            style={{ width: gridWidth, height: gridHeight }}
          >
            <GridRow {...rowProps(0)} touchedColumns={touchedColumns} />
            {bodyRows.map((row) => {
              const isDragged = drag?.key === String(row);
              return (
                <GridRow
                  key={row}
                  {...rowProps(row)}
                  isReorderable={(row >= drawn.firstRow && row <= drawn.lastRow) || isDragged}
                  isDragged={isDragged}
                  offset={drag?.offsets[String(row)]}
                  isSliding={!!drag && (!isDragged || drag.isSettling)}
                />
              );
            })}
          </div>
          <div className="sticky top-0 z-20" style={{ marginLeft: gridWidth, width: ADD_COLUMN_WIDTH_PX }}>
            <div className="grid place-items-center" style={{ height: ROW_HEIGHT_PX }}>
              <button
                type="button"
                onClick={handleAddColumn}
                aria-label={t("csv.addColumn")}
                title={t("csv.addColumn")}
                className="icon-button text-text-muted size-6 text-[15px]"
              >
                <i className="ic-plus" aria-hidden="true" />
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAddRow}
            style={{ top: gridHeight + 4 }}
            className="text-text-muted hover:bg-hover hover:text-text absolute left-0 flex h-8 items-center gap-2 rounded-md px-3 text-[13px] transition-colors duration-100"
          >
            <i className="ic-plus" aria-hidden="true" />
            {t("csv.addRow")}
          </button>
        </div>
      </div>
      {tooltip.bubble}
    </div>
  );
}
