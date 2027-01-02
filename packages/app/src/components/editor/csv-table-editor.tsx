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
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";

import { registerEditingHandler, type EditingAction } from "../../commands/editing";
import { registerTableHandler, type TableAction } from "../../commands/table";
import {
  addCellToSelection,
  addColumn,
  addLinesToSelection,
  addRow,
  cellAlignment,
  cellAt,
  columnLefts,
  columnWidthOf,
  copySelection,
  deleteColumns,
  deleteRows,
  distinctValues,
  extendSelection,
  fillWrites,
  insertColumns,
  insertRows,
  isCellSelected,
  isColumnWrapped,
  MAX_FITTED_WIDTH_PX,
  moveCell,
  moveColumns,
  moveRows,
  parseClipboard,
  pasteValues,
  rangeBounds,
  readsDecimalComma,
  resolveGridKey,
  revealCell,
  rowHeightOf,
  rowTopOf,
  selectAll,
  selectCell,
  selectColumns,
  selectedCells,
  selectionAlignment,
  selectionColumns,
  selectionFigures,
  selectionRows,
  selectRows,
  setAlignment,
  setCell,
  setColumnWidth,
  setWrap,
  sortRows,
  visibleWindow,
  wholeColumns,
  wholeRows,
  wrappedLineCount,
  writeCells,
  type Alignment,
  type CellBounds,
  type CellPosition,
  type ClipboardContent,
  type ColumnFilter,
  type GridLayout,
  type GridMotion,
  type GridViewport,
  type LineMaps,
  type SelectionFigures,
  type SortDirection,
  type StructuralEdit,
  type TableSelection,
} from "../../domain/table";
import { t, useLocale } from "../../i18n";
import type { TableStore } from "../../state/tables";
import { useReducedMotion } from "../../theme/appearance";
import { Menu, type MenuEntry } from "../menu/menu";
import { useReorderDrag } from "../use-reorder-drag";
import { CellBar } from "./csv-table/cell-bar";
import { useCellTooltip } from "./csv-table/cell-tooltip";
import { FilterPanel } from "./csv-table/filter-panel";
import {
  CELL_PADDING_X_PX,
  CELL_PADDING_Y_PX,
  GridRow,
  gridCellId,
  LINE_HEIGHT_PX,
  ROW_HEIGHT_PX,
  ROW_NUMBER_WIDTH_PX,
  shownValue,
} from "./csv-table/grid-row";
import { insertLineBreak } from "./csv-table/line-break";
import { readClipboardCells, writeCellsToClipboard } from "./csv-table/table-clipboard";
import { createTableFindTarget, type TableFindState } from "./csv-table/table-find-target";
import { cellMenuEntries, columnMenuEntries, rowMenuEntries, type TableOperations } from "./csv-table/table-menus";
import type { TableSession } from "./csv-table/table-session";
import { approximateMeasure, createTextMeasure, type MeasureText } from "./csv-table/text-measure";
import { useCoarsePointer } from "./csv-table/use-coarse-pointer";
import { useCsvTable } from "./csv-table/use-csv-table";
import { useTableFilter } from "./csv-table/use-table-filter";
import { useTableLook } from "./csv-table/use-table-look";
import type { FindTarget } from "./find-target";

/** The width of the end of the header that holds Add column, in pixels. */
const ADD_COLUMN_WIDTH_PX = 36;
/** How many rows and columns the grid draws beyond each edge of the view, so a scroll shows drawn cells. */
const OVERSCAN = { rows: 8, columns: 3 } as const;
/** The view's size before it is measured, and where nothing measures it, such as jsdom. */
const UNMEASURED_VIEWPORT = { width: 1280, height: 800 } as const;
/** Body rows run down the table; each row carries its record index. */
const ROW_DRAG_OPTIONS = { axis: "y", itemAttribute: "data-row-key" } as const;
/** Columns run across it; each header cell carries its column index. */
const COLUMN_DRAG_OPTIONS = { axis: "x", itemAttribute: "data-column-key" } as const;
const EDITOR_ALIGN_CLASSES = { left: "text-left", center: "text-center", right: "text-right" } as const;
/** The room a header's grip and chevron take beside its name, in pixels. */
const HEADER_CONTROLS_PX = 28;
/** How far a press may move, in pixels, and still be a click that opens a row's menu. */
const CLICK_SLOP_PX = 4;
/** How long a finger rests before the right-click menu opens, and how far it may move meanwhile, in pixels. */
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP_PX = 10;

/** What the status bar shows about the table: the rows a filter leaves, and the selection's figures. */
export interface TableStatus {
  /** The rows shown and all the rows below the header, while a filter is set. */
  rows: { shown: number; total: number } | null;
  figures: SelectionFigures | null;
}

interface CsvTableEditorProps {
  /** Raw CSV string content. */
  content: string;
  /** Callback fired whenever a cell or structure edit changes the CSV text. */
  onChange: (newContent: string) => void;
  /** Set to the table's find target while it is shown, so the find bar searches every record. */
  findTargetRef?: RefObject<FindTarget | null>;
  /** Cut, Copy, and Paste as the app's commands, which open the right-click menu. */
  clipboardMenuItems?: readonly MenuEntry[];
  /** The device's store of each file's alignments, widths, and wrapped columns, and this file's key in it. */
  store?: TableStore;
  storeKey?: string;
  /** What the tab keeps of its table while another view shows, kept by the owner of the tabs. */
  session?: TableSession;
  /** Receives what the status bar shows about the table, and null when the table closes. */
  onStatusChange?: (status: TableStatus | null) => void;
  /** Called when a filter changes which rows show, so an open find bar searches the rows shown again. */
  onShownRowsChange?: () => void;
}

/** A cell being edited: in the cell itself or in the cell bar, and the value it had before. */
interface CellEdit {
  cell: CellPosition;
  value: string;
  original: string;
  source: "cell" | "bar";
}

/** A menu the table opened, and where. */
interface OpenMenu {
  label: string;
  /** Where focus goes as it closes: the grid, unless the menu is a row number's, which keeps it. */
  returnFocusTo?: Element | null;
  items: readonly MenuEntry[];
  x: number;
  y: number;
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

/** The lines a move takes, given those selected and the one pressed: the selection when it holds the line. */
function linesToMove(selected: readonly number[], line: number): number[] {
  return selected.includes(line) ? [...selected] : [line];
}

/**
 * Where a block of lines lands when it is dragged onto `target`, as `moveRows` and `moveColumns`
 * take it: just past the target moving forward, just before it moving back.
 */
function dropIndex(block: readonly number[], dragged: number, target: number): number {
  const place = target - block.filter((line) => line < target).length;
  return target > dragged ? place + 1 : place;
}

/** The lines' new places after an edit that moved them, in order. */
function movedTo(lines: readonly number[], map: readonly number[] | undefined): number[] {
  return lines.map((line) => map?.[line] ?? line).sort((a, b) => a - b);
}

/**
 * The table view of a CSV file, a grid that works like a spreadsheet's while the file stays plain
 * CSV, as the CSV table spec defines. It draws only the rows and columns in view, so its cost follows
 * the window. The first record is the header, edited like any cell, and the header and the row
 * numbers stay in view. The grid takes focus as one control, at its active cell; the cell bar above
 * it shows and edits the active cell's whole value, and its buttons align and wrap the selection. A
 * column's chevron opens its menu, a row's number its own, and a right click one for the selection.
 * Rows and columns move by dragging their number or grip, or with Shift and an arrow while it has
 * focus, which Left from a row's first cell or Up from a column's header gives it; filters hide rows in the view only; alignments, widths, and wrapped columns are kept on the
 * device.
 *
 * @param props - CsvTableEditor properties.
 * @returns Tabular CSV editing interface.
 */
export function CsvTableEditor({
  content,
  onChange,
  findTargetRef,
  clipboardMenuItems = [],
  store,
  storeKey,
  session: tabSession,
  onStatusChange,
  onShownRowsChange,
}: CsvTableEditorProps) {
  const ownSessionRef = useRef<TableSession>({});
  const session = tabSession ?? ownSessionRef.current;
  const linesMovedRef = useRef<(lines: LineMaps) => void>(undefined);
  const handleLinesMoved = useCallback((lines: LineMaps) => linesMovedRef.current?.(lines), []);
  const table = useCsvTable(content, onChange, { onLinesMoved: handleLinesMoved, session });
  const { rows, selection, columnCount } = table;
  const rowCount = rows.length;
  const { look, update: updateLook, follow: followLook } = useTableLook(store, { storeKey, session });
  const view = useTableFilter(rows, { revision: table.revision, session });
  linesMovedRef.current = (lines) => {
    followLook(lines);
    view.follow(lines);
  };
  const delimiter = table.format.delimiter;
  const reading = useMemo(() => ({ decimalComma: readsDecimalComma(delimiter) }), [delimiter]);
  const locale = useLocale();
  const compareText = useMemo(() => new Intl.Collator(locale, { sensitivity: "accent" }).compare, [locale]);
  const isTouch = useCoarsePointer();

  const gridId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [edit, setEdit] = useState<CellEdit | null>(null);
  const editRef = useRef(edit);
  editRef.current = edit;
  const [found, setFound] = useState<TableFindState>({ matches: [], current: -1 });
  const [viewport, setViewport] = useState<GridViewport>({
    scrollTop: session.scroll?.top ?? 0,
    scrollLeft: session.scroll?.left ?? 0,
    ...UNMEASURED_VIEWPORT,
  });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [filterColumn, setFilterColumn] = useState<number | null>(null);
  const tooltip = useCellTooltip();
  const isReducedMotion = useReducedMotion();
  const [measure, setMeasure] = useState<MeasureText>(() => approximateMeasure);

  // Text is measured in the grid's own font once it shows.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const font = grid ? getComputedStyle(grid).font : "";
    if (font) {
      setMeasure(() => createTextMeasure(font));
    }
  }, []);

  // Layout

  const widths = useMemo(
    () => Array.from({ length: columnCount }, (_, column) => columnWidthOf(look, column)),
    [columnCount, look],
  );
  const lefts = useMemo(() => columnLefts(widths), [widths]);
  const wrappedColumns = useMemo(
    () => [...look.columns].filter(([column, value]) => value.wrap && column < columnCount).map(([column]) => column),
    [columnCount, look.columns],
  );
  const { shownCount, toRecord, toView, isShown, setFilter, clearAll: clearAllFilters } = view;
  // Rows are as tall as their tallest wrapped value; without a wrapped column every row is one line.
  const rowTops = useMemo(() => {
    if (wrappedColumns.length === 0) {
      return undefined;
    }
    const tops = [0];
    for (let index = 0; index < shownCount; index++) {
      const record = rows[toRecord(index)] ?? [];
      let height = ROW_HEIGHT_PX;
      for (const column of wrappedColumns) {
        const room = widths[column]! - 2 * CELL_PADDING_X_PX - (index === 0 ? HEADER_CONTROLS_PX : 0);
        const lines = wrappedLineCount(record[column] ?? "", { width: Math.max(room, 1), measure });
        height = Math.max(height, lines * LINE_HEIGHT_PX + 2 * CELL_PADDING_Y_PX);
      }
      tops.push(tops.at(-1)! + height);
    }
    return tops;
  }, [measure, rows, shownCount, toRecord, widths, wrappedColumns]);

  const layout = useMemo<GridLayout>(
    () => ({
      headerHeight: rowTops ? rowTops[1]! : ROW_HEIGHT_PX,
      rowHeight: ROW_HEIGHT_PX,
      rowNumberWidth: ROW_NUMBER_WIDTH_PX,
      columnLefts: lefts,
      rowTops,
    }),
    [lefts, rowTops],
  );
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const gridWidth = ROW_NUMBER_WIDTH_PX + (lefts.at(-1) ?? 0);
  const gridHeight = rowTopOf(layout, shownCount);

  // The view's size, measured before the first paint and again whenever it changes.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return undefined;
    }
    const measureView = () => {
      if (scroller.clientWidth > 0 && scroller.clientHeight > 0) {
        setViewport((previous) =>
          previous.width === scroller.clientWidth && previous.height === scroller.clientHeight
            ? previous
            : { ...previous, width: scroller.clientWidth, height: scroller.clientHeight },
        );
      }
    };
    measureView();
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(measureView);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const { scrollTop, scrollLeft } = viewport;
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (scroller && session.scroll) {
      scroller.scrollTop = session.scroll.top;
      scroller.scrollLeft = session.scroll.left;
    }
  }, [session]);
  useEffect(() => {
    session.scroll = { top: scrollTop, left: scrollLeft };
  }, [session, scrollTop, scrollLeft]);

  const scrollFrameRef = useRef(0);
  const handleScroll = () => {
    tooltip.hide();
    cancelLongPress();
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

  const toViewRef = useRef(toView);
  toViewRef.current = toView;

  /** Scrolls a cell into view, drawing at once the rows and columns it brings into view. */
  const reveal = useCallback((cell: CellPosition) => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return;
    }
    const shown = { row: toViewRef.current(cell.row), column: cell.column };
    const next = revealCell(shown, viewportRef.current, layoutRef.current);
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
  // The rows the view shows, in its order, which the keys move through.
  const shownRows = useMemo(() => (view.shown ? view.shown.map((record) => rows[record]!) : rows), [rows, view.shown]);

  /** A range's edges in the view: from its first shown row to its last, or null when it shows none. */
  const toViewBounds = useCallback(
    (range: CellBounds): CellBounds | null => {
      const top = toView(range.top);
      const bottom = isShown(range.bottom) ? toView(range.bottom) : toView(range.bottom) - 1;
      return bottom < top ? null : { ...range, top, bottom };
    },
    [isShown, toView],
  );

  const move = useCallback(
    (motion: GridMotion, isExtending: boolean) => {
      const state = table.read();
      const motionTable = { rows: shownRows, columnCount, pageRows };
      const inView = (cell: CellPosition) => ({ row: toView(cell.row), column: cell.column });
      const toCell = (cell: CellPosition) => ({ row: toRecord(cell.row), column: cell.column });
      if (isExtending) {
        const from = state.selection.ranges.at(-1)?.focus ?? state.selection.active;
        const focus = toCell(moveCell(inView(from), motion, motionTable));
        table.select(extendSelection(state.selection, focus));
        reveal(focus);
        return;
      }
      const to = toCell(moveCell(inView(state.selection.active), motion, motionTable));
      table.select(selectCell(to));
      reveal(to);
    },
    [columnCount, pageRows, reveal, shownRows, table, toRecord, toView],
  );

  // Clipboard and history

  /** The selection as the view shows it, so a copy leaves out the rows a filter hides. */
  const copy = useCallback(() => {
    const state = table.read();
    if (!view.shown) {
      return copySelection(state.rows, state.selection);
    }
    const ranges = state.selection.ranges.flatMap((range) => {
      const shown = toViewBounds(rangeBounds(range));
      return shown
        ? [{ anchor: { row: shown.top, column: shown.left }, focus: { row: shown.bottom, column: shown.right } }]
        : [];
    });
    const active = { row: toView(state.selection.active.row), column: state.selection.active.column };
    return copySelection(shownRows, {
      active,
      ranges: ranges.length > 0 ? ranges : [{ anchor: active, focus: active }],
    });
  }, [shownRows, table, toView, toViewBounds, view.shown]);

  const clearCells = useCallback(
    (cellsOf: (selection: TableSelection) => TableSelection = (selection) => selection) =>
      table.apply((state) => ({
        rows: writeCells(
          state.rows,
          [...selectedCells(cellsOf(state.selection))]
            .filter((cell) => isShown(cell.row))
            .map((cell) => ({ ...cell, value: "" })),
        ),
        selection: state.selection,
      })),
    [isShown, table],
  );

  /** Clears what `copy` took, its one range, so a cut never clears a value the clipboard doesn't hold. */
  const clearCopied = useCallback(
    () =>
      clearCells((selection) => {
        const copied = selection.ranges.find((range) => toViewBounds(rangeBounds(range)) !== null);
        return { ...selection, ranges: copied ? [copied] : [] };
      }),
    [clearCells, toViewBounds],
  );

  const paste = useCallback(
    (content: ClipboardContent) => {
      const values = parseClipboard(content);
      table.apply((state) => pasteValues(state.rows, state.selection, values));
    },
    [table],
  );

  /** Whether focus is the grid's: on the grid, or on a row's number or a column's grip inside it. */
  const hasGridFocus = useCallback(() => {
    const focused = document.activeElement;
    const grid = gridRef.current;
    return (
      !!grid &&
      (focused === grid ||
        (grid.contains(focused) &&
          (focused?.hasAttribute("data-row-handle") === true || focused?.hasAttribute("data-column-handle") === true)))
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
        clearCopied();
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
  }, [clearCopied, copy, hasGridFocus, paste]);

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
            clearCopied();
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
  }, [bounds, clearCopied, copy, paste, table]);

  // Find

  const latestRef = useRef({ table, reveal, focusGrid, isShown: view.isShown });
  latestRef.current = { table, reveal, focusGrid, isShown: view.isShown };
  // Set before any effect runs, so an open find bar searches the table as soon as it shows.
  useLayoutEffect(() => {
    if (!findTargetRef) {
      return undefined;
    }
    const target = createTableFindTarget({
      readRows: () => latestRef.current.table.read().rows,
      isRowShown: (row) => latestRef.current.isShown(row),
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

  const onShownRowsChangeRef = useRef(onShownRowsChange);
  onShownRowsChangeRef.current = onShownRowsChange;
  const isFirstShownRef = useRef(true);
  useEffect(() => {
    if (isFirstShownRef.current) {
      isFirstShownRef.current = false;
      return;
    }
    onShownRowsChangeRef.current?.();
  }, [view.shown]);

  const foundKeys = useMemo(() => new Set(found.matches.map(cellKey)), [found.matches]);
  const currentMatch = found.matches[found.current];
  const currentMatchKey = currentMatch ? cellKey(currentMatch) : null;

  // Rows and columns

  // Set when a row or column is moved from the keyboard, so its number or grip takes focus again in its new place.
  const movedLineRef = useRef<{ axis: "row" | "column"; index: number } | null>(null);

  /** Makes an edit that moves, inserts, or deletes lines, as one step, and selects what it gives. */
  const applyStructural = useCallback(
    (
      edit: (state: {
        rows: typeof rows;
        selection: TableSelection;
      }) => (StructuralEdit & { selection: TableSelection }) | null,
    ) => {
      commitEdit();
      table.apply((state) => {
        const next = edit(state);
        return next && next.rows !== state.rows ? next : null;
      });
    },
    [commitEdit, table],
  );

  /** Moves rows below the header together so they land just past or before `target`, as a drag does. */
  const moveRowsTo = useCallback(
    (block: readonly number[], dragged: number, target: number) => {
      let landed: number[] = [];
      applyStructural((state) => {
        const next = moveRows(state.rows, { indexes: block, to: dropIndex(block, dragged, target) });
        landed = movedTo(block, next.lines.rows);
        const nextBounds = { rowCount: next.rows.length, columnCount };
        return {
          ...next,
          selection: selectRows({ from: landed[0]!, to: landed.at(-1)! }, nextBounds),
        };
      });
      return landed;
    },
    [applyStructural, columnCount],
  );

  const moveColumnsTo = useCallback(
    (block: readonly number[], dragged: number, target: number) => {
      let landed: number[] = [];
      applyStructural((state) => {
        const next = moveColumns(state.rows, { indexes: block, to: dropIndex(block, dragged, target) });
        landed = movedTo(block, next.lines.columns);
        return {
          ...next,
          selection: selectColumns(
            { from: landed[0]!, to: landed.at(-1)! },
            { rowCount: next.rows.length, columnCount },
          ),
        };
      });
      return landed;
    },
    [applyStructural, columnCount],
  );

  /** The rows a drag or a key moves: the selected rows when they hold `row`, else `row` alone. */
  const rowBlock = useCallback(
    (row: number) =>
      linesToMove(
        wholeRows(table.read().selection, bounds).filter((index) => index > 0),
        row,
      ),
    [bounds, table],
  );
  const columnBlock = useCallback(
    (column: number) => linesToMove(wholeColumns(table.read().selection, bounds), column),
    [bounds, table],
  );

  const { drag, startDrag } = useReorderDrag(
    scrollRef,
    (key, _toIndex, toKey) => {
      const row = Number(key);
      const target = Number(toKey);
      const block = rowBlock(row);
      if (!block.includes(target)) {
        moveRowsTo(block, row, target);
      }
    },
    isReducedMotion,
    ROW_DRAG_OPTIONS,
  );

  const { drag: columnDrag, startDrag: startColumnDrag } = useReorderDrag(
    scrollRef,
    (key, _toIndex, toKey) => {
      const column = Number(key);
      const target = Number(toKey);
      const block = columnBlock(column);
      if (!block.includes(target)) {
        moveColumnsTo(block, column, target);
      }
    },
    isReducedMotion,
    COLUMN_DRAG_OPTIONS,
  );

  /** Moves lines one place, past the next row shown or the next column, as Shift and an arrow do. */
  const stepRows = useCallback(
    (block: readonly number[], step: -1 | 1) => {
      const edge = step > 0 ? Math.max(...block) : Math.min(...block);
      const target = toRecord(toView(edge) + step);
      if (target < 1 || target === edge || block.includes(target)) {
        return null;
      }
      return moveRowsTo(block, edge, target);
    },
    [moveRowsTo, toRecord, toView],
  );

  const stepColumns = useCallback(
    (block: readonly number[], step: -1 | 1) => {
      const edge = step > 0 ? Math.max(...block) : Math.min(...block);
      const target = edge + step;
      if (target < 0 || target >= columnCount) {
        return null;
      }
      return moveColumnsTo(block, edge, target);
    },
    [columnCount, moveColumnsTo],
  );

  /** Focuses the number or grip `movedLineRef` names, once it is drawn. */
  const focusMovedLine = useCallback(() => {
    const moved = movedLineRef.current;
    if (moved === null) {
      return;
    }
    const selector =
      moved.axis === "row"
        ? `[data-row="${moved.index}"] [data-row-handle]`
        : `[data-column-key="${moved.index}"] [data-column-handle]`;
    const handle = gridRef.current?.querySelector<HTMLElement>(selector);
    if (handle) {
      movedLineRef.current = null;
      handle.focus();
    }
  }, []);
  useEffect(focusMovedLine, [focusMovedLine, rows, selection]);

  /**
   * Moves focus to a row's number or a column's grip, making its first cell or its header the active
   * cell unless `isSelecting` is false, as when focus comes from that cell.
   */
  const focusHandle = (line: { axis: "row" | "column"; index: number }, isSelecting = true) => {
    movedLineRef.current = line;
    if (isSelecting) {
      const cell = line.axis === "row" ? { row: line.index, column: 0 } : { row: 0, column: line.index };
      table.select(selectCell(cell));
      reveal(cell);
    }
    focusMovedLine();
  };

  /** Returns focus from a number or a grip to the cells, at `cell`. */
  const leaveHandle = (cell: CellPosition) => {
    const { active } = table.read().selection;
    if (active.row !== cell.row || active.column !== cell.column) {
      table.select(selectCell(cell));
    }
    focusGrid();
  };

  const handleAddRow = () => {
    commitEdit();
    table.apply((state) => {
      const next = addRow(state.rows);
      return { rows: next, selection: selectCell({ row: next.length - 1, column: state.selection.active.column }) };
    });
    reveal({ row: table.read().rows.length - 1, column: table.read().selection.active.column });
    // Typing goes straight into the new row, as it does in a spreadsheet.
    focusGrid();
  };

  const handleAddColumn = () => {
    commitEdit();
    table.apply((state) => {
      const next = addColumn(state.rows);
      return { rows: next, selection: selectCell({ row: 0, column: next[0]!.length - 1 }) };
    });
    // Typing names the new column, its header the active cell.
    focusGrid();
  };

  // A filter that hides the active cell's row moves it to the next row shown.
  useEffect(() => {
    const { active } = table.read().selection;
    if (!isShown(active.row)) {
      table.select(selectCell({ row: toRecord(toView(active.row)), column: active.column }));
    }
  }, [isShown, table, toRecord, toView]);

  // The table's operations, which the menus, the cell bar, and the Table commands run.

  const operations = useMemo<TableOperations>(
    () => ({
      insertRows: (where, lines) => {
        const at = where === "above" ? Math.max(Math.min(...lines), 1) : Math.max(...lines) + 1;
        const count = lines.length;
        applyStructural((state) => {
          const next = insertRows(state.rows, { at, count });
          return {
            ...next,
            selection: selectRows({ from: at, to: at + count - 1 }, { rowCount: next.rows.length, columnCount }),
          };
        });
      },
      insertColumns: (where, lines) => {
        const at = where === "left" ? Math.min(...lines) : Math.max(...lines) + 1;
        const count = lines.length;
        applyStructural((state) => {
          const next = insertColumns(state.rows, { at, count });
          return {
            ...next,
            selection: selectColumns(
              { from: at, to: at + count - 1 },
              { rowCount: next.rows.length, columnCount: columnCount + count },
            ),
          };
        });
      },
      deleteRows: (lines) =>
        applyStructural((state) => {
          const next = deleteRows(state.rows, lines);
          const row = Math.min(Math.min(...lines), next.rows.length - 1);
          return { ...next, selection: selectCell({ row, column: state.selection.active.column }) };
        }),
      deleteColumns: (lines) => {
        if (lines.length >= columnCount) {
          return;
        }
        applyStructural((state) => {
          const next = deleteColumns(state.rows, lines);
          const column = Math.min(Math.min(...lines), columnCount - lines.length - 1);
          return { ...next, selection: selectCell({ row: state.selection.active.row, column }) };
        });
      },
      sort: (column, direction: SortDirection) =>
        applyStructural((state) => ({
          ...sortRows(state.rows, { column, direction, compareText, decimalComma: reading.decimalComma }),
          selection: state.selection,
        })),
      openFilter: (column) => {
        commitEdit();
        reveal({ row: 0, column });
        setMenu(null);
        setFilterColumn(column);
      },
      clearFilter: (column) => setFilter(column, null),
      clearAllFilters,
      align: (align: Alignment) =>
        updateLook((current) => setAlignment(current, { selection: table.read().selection, bounds, align })),
      toggleWrap: () => {
        const columns = selectionColumns(table.read().selection);
        updateLook((current) =>
          setWrap(current, { columns, wrap: !columns.every((column) => isColumnWrapped(current, column)) }),
        );
      },
      moveRows: (lines, step) => void stepRows(lines, step),
      moveColumns: (lines, step) => void stepColumns(lines, step),
    }),
    [
      applyStructural,
      bounds,
      columnCount,
      commitEdit,
      compareText,
      reading.decimalComma,
      reveal,
      stepColumns,
      stepRows,
      table,
      updateLook,
      clearAllFilters,
      setFilter,
    ],
  );

  // The Table commands act on the selection of the table shown.
  useEffect(
    () =>
      registerTableHandler((action: TableAction) => {
        const state = table.read();
        const lines = { rows: selectionRows(state.selection), columns: selectionColumns(state.selection) };
        const bodyRows = lines.rows.filter((row) => row > 0);
        const column = state.selection.active.column;
        switch (action) {
          case "insertRowAbove":
            if (!lines.rows.includes(0)) {
              operations.insertRows("above", bodyRows);
            }
            return;
          case "insertRowBelow":
            operations.insertRows("below", lines.rows);
            return;
          case "insertColumnLeft":
            operations.insertColumns("left", lines.columns);
            return;
          case "insertColumnRight":
            operations.insertColumns("right", lines.columns);
            return;
          case "deleteRows":
            if (bodyRows.length > 0) {
              operations.deleteRows(bodyRows);
            }
            return;
          case "deleteColumns":
            operations.deleteColumns(lines.columns);
            return;
          case "sortAscending":
            operations.sort(column, "ascending");
            return;
          case "sortDescending":
            operations.sort(column, "descending");
            return;
          case "filter":
            operations.openFilter(column);
            return;
          case "clearAllFilters":
            operations.clearAllFilters();
            return;
          case "alignLeft":
            operations.align("left");
            return;
          case "alignCenter":
            operations.align("center");
            return;
          case "alignRight":
            operations.align("right");
            return;
          case "wrapText":
            operations.toggleWrap();
            return;
        }
      }),
    [operations, table],
  );

  // Menus

  const menuContext = { operations, rowCount, columnCount, isTouch };
  const alignment = useMemo(
    () => selectionAlignment(look, { rows, selection, reading }),
    [look, reading, rows, selection],
  );
  const isSelectionWrapped = selectionColumns(selection).every((column) => isColumnWrapped(look, column));
  const filteredColumns = useMemo(() => new Set(view.filters.keys()), [view.filters]);

  const openColumnMenu = (column: number, at: { x: number; y: number }) =>
    setMenu({
      label: t("csv.columnActions", { column: columnName(column) }),
      items: columnMenuEntries(menuContext, {
        columns: columnBlock(column),
        column,
        isFiltered: filteredColumns.has(column),
      }),
      returnFocusTo: gridRef.current,
      ...at,
    });

  const openRowMenu = (row: number, at: { x: number; y: number }) =>
    setMenu({ label: t("csv.rowActions"), items: rowMenuEntries(menuContext, rowBlock(row)), ...at });

  const openCellMenu = (at: { x: number; y: number }) => {
    const state = table.read();
    setMenu({
      label: t("csv.tableActions"),
      items: cellMenuEntries(menuContext, {
        rows: selectionRows(state.selection),
        columns: selectionColumns(state.selection),
        column: state.selection.active.column,
        alignment: selectionAlignment(look, { rows: state.rows, selection: state.selection, reading }),
        isWrapped: selectionColumns(state.selection).every((column) => isColumnWrapped(look, column)),
        isFiltered: view.isFiltered,
        clipboard: clipboardMenuItems,
      }),
      returnFocusTo: gridRef.current,
      ...at,
    });
  };

  /** Where a menu opened from the keyboard goes: under the element, or the grid's corner when it isn't drawn. */
  const anchorOf = (element: Element | null | undefined) => {
    const box = (element ?? gridRef.current)?.getBoundingClientRect();
    return { x: box?.left ?? 0, y: box?.bottom ?? 0 };
  };

  const handleContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    // Shift keeps the browser's own menu, as everywhere in the editor.
    if (event.shiftKey) {
      return;
    }
    const element = event.target as HTMLElement;
    if (element.closest("textarea")) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    // A long press opened the menu already; where the browser also fires contextmenu, it opens no second one.
    if (longPressedRef.current) {
      return;
    }
    cancelLongPress();
    openMenuAt(element, { x: event.clientX, y: event.clientY });
  };

  /** Opens the menu a right click or a long press on `element` opens: its row's, or the selection's. */
  const openMenuAt = (element: HTMLElement, at: { x: number; y: number }) => {
    commitEdit();
    tooltip.hide();
    const handle = element.closest<HTMLElement>("[data-row-handle]");
    if (handle) {
      const row = Number(handle.closest<HTMLElement>("[data-row]")?.dataset.row);
      if (!wholeRows(table.read().selection, bounds).includes(row)) {
        table.select(selectRows({ from: row, to: row }, bounds));
      }
      openRowMenu(row, at);
      return;
    }
    const cell = parseCellKey(element.closest<HTMLElement>("[data-cell]")?.dataset.cell);
    if (cell && !isCellSelected(table.read().selection, cell)) {
      table.select(selectCell(cell));
    }
    focusGrid();
    openCellMenu(at);
  };

  // Filters

  const filterPanel = (() => {
    if (filterColumn === null || filterColumn >= columnCount) {
      return null;
    }
    const scroller = scrollRef.current?.getBoundingClientRect();
    const grid = gridRef.current?.getBoundingClientRect();
    const x = (grid?.left ?? 0) + ROW_NUMBER_WIDTH_PX + lefts[filterColumn]!;
    const y = (scroller?.top ?? 0) + layout.headerHeight + 2;
    return { column: filterColumn, x, y };
  })();
  const filterValues = useMemo(
    () => (filterColumn === null ? null : distinctValues(rows, { column: filterColumn, compareText })),
    // The list is read once as the panel opens, so it doesn't move under the pointer as rows hide.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [filterColumn],
  );

  const closeFilter = useCallback(() => {
    setFilterColumn(null);
    focusGrid();
  }, [focusGrid]);

  // Widths

  /** Fits a column to its widest value among the rows drawn, header included, up to 600 pixels. */
  const fitColumn = (column: number, drawnRows: readonly number[]) => {
    let widest = measure(shownValue(rows[0]?.[column] ?? "")) + HEADER_CONTROLS_PX;
    for (const row of drawnRows) {
      widest = Math.max(widest, measure(shownValue(rows[row]?.[column] ?? "")));
    }
    const width = Math.min(Math.ceil(widest + 2 * CELL_PADDING_X_PX + 2), MAX_FITTED_WIDTH_PX);
    updateLook((current) => setColumnWidth(current, { column, width }));
  };

  const startResize = (column: number, event: PointerEvent<HTMLElement>) => {
    const startX = event.clientX;
    const startWidth = widths[column] ?? 0;
    const pointerId = event.pointerId;
    const handleMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId === pointerId) {
        updateLook((current) => setColumnWidth(current, { column, width: startWidth + move.clientX - startX }), {
          isDraft: true,
        });
      }
    };
    const handleUp = (up: globalThis.PointerEvent) => {
      if (up.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      // Kept once, as the edge is let go.
      updateLook((current) => current);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  // The fill handle

  const [fillTarget, setFillTarget] = useState<CellBounds | null>(null);

  const startFill = (event: PointerEvent<HTMLElement>) => {
    const state = table.read();
    const range = state.selection.ranges[0];
    if (!range || state.selection.ranges.length !== 1) {
      return;
    }
    const source = rangeBounds(range);
    const pointerId = event.pointerId;
    let target: CellBounds | null = null;
    const targetAt = (pointer: globalThis.PointerEvent): CellBounds | null => {
      const box = gridRef.current?.getBoundingClientRect();
      const shown = cellAt(
        layoutRef.current,
        { x: pointer.clientX - (box?.left ?? 0), y: pointer.clientY - (box?.top ?? 0) },
        shownCount,
      );
      const sourceBottom = toView(source.bottom);
      const down = shown.row - sourceBottom;
      const right = shown.column - source.right;
      if (down > 0 && down >= right) {
        return { ...source, bottom: toRecord(shown.row) };
      }
      return right > 0 ? { ...source, right: shown.column } : null;
    };
    const handleMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId === pointerId) {
        target = targetAt(move);
        setFillTarget(target);
      }
    };
    const handleUp = (up: globalThis.PointerEvent) => {
      if (up.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      target = up.type === "pointercancel" ? null : (targetAt(up) ?? target);
      setFillTarget(null);
      if (target) {
        fill(source, target);
      }
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  /** Fills from the selection to `target` through the rows shown, as one step, and selects both. */
  const fill = (source: CellBounds, target: CellBounds) => {
    const shownSource = toViewBounds(source);
    const shownTarget = toViewBounds(target);
    if (!shownSource || !shownTarget) {
      return;
    }
    table.apply((state) => {
      const writes = fillWrites(view.shown ? view.shown.map((record) => state.rows[record]!) : state.rows, {
        source: shownSource,
        target: shownTarget,
        decimalComma: reading.decimalComma,
      }).map((write) => ({ ...write, row: toRecord(write.row) }));
      return {
        rows: writeCells(state.rows, writes),
        selection: {
          active: state.selection.active,
          ranges: [
            {
              anchor: { row: target.top, column: target.left },
              focus: { row: target.bottom, column: target.right },
            },
          ],
        },
      };
    });
  };

  // Touch selection handles

  /**
   * Drags a corner of the selection on a touch screen, where a finger dragging across cells scrolls:
   * the opposite corner stays, and the active cell with it unless the range leaves it out.
   */
  const startSelectionDrag = (event: PointerEvent<HTMLElement>, corner: "start" | "end") => {
    const state = table.read();
    const range = state.selection.ranges[0];
    if (!range || state.selection.ranges.length !== 1) {
      return;
    }
    const source = rangeBounds(range);
    const fixed =
      corner === "end" ? { row: source.top, column: source.left } : { row: source.bottom, column: source.right };
    const pointerId = event.pointerId;
    const handleMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId !== pointerId) {
        return;
      }
      const box = gridRef.current?.getBoundingClientRect();
      const shown = cellAt(
        layoutRef.current,
        { x: move.clientX - (box?.left ?? 0), y: move.clientY - (box?.top ?? 0) },
        shownCount,
      );
      // A range of the rows below the header stays below it.
      const focus = { row: toRecord(fixed.row > 0 ? Math.max(shown.row, 1) : shown.row), column: shown.column };
      const bounds = rangeBounds({ anchor: fixed, focus });
      const { active } = state.selection;
      const isActiveInside =
        active.row >= bounds.top &&
        active.row <= bounds.bottom &&
        active.column >= bounds.left &&
        active.column <= bounds.right;
      table.select({ active: isActiveInside ? active : fixed, ranges: [{ anchor: fixed, focus }] });
    };
    const handleUp = (up: globalThis.PointerEvent) => {
      if (up.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  // Keys

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const isRowHandle = target.hasAttribute("data-row-handle");
    const isColumnHandle = target.hasAttribute("data-column-handle");
    if (target !== gridRef.current && !isRowHandle && !isColumnHandle) {
      return;
    }
    tooltip.hide();
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      commitEdit();
      if (isRowHandle) {
        openRowMenu(Number(target.closest<HTMLElement>("[data-row]")?.dataset.row), anchorOf(target));
      } else if (isColumnHandle) {
        openColumnMenu(Number(target.closest<HTMLElement>("[data-column-key]")?.dataset.columnKey), anchorOf(target));
      } else {
        const { active } = table.read().selection;
        openCellMenu(anchorOf(document.getElementById(gridCellId(gridId, active.row, active.column))));
      }
      return;
    }
    if (isRowHandle && event.shiftKey && /^Arrow(Up|Down)$/.test(event.key)) {
      // Moves the row, or the selected rows with it, one place, stopping at the ends of the table.
      event.preventDefault();
      const row = Number(target.closest<HTMLElement>("[data-row]")?.dataset.row);
      const block = rowBlock(row);
      const landed = stepRows(block, event.key === "ArrowDown" ? 1 : -1);
      if (landed) {
        movedLineRef.current = { axis: "row", index: landed[block.indexOf(row)]! };
      }
      return;
    }
    if (isColumnHandle && event.shiftKey && /^Arrow(Left|Right)$/.test(event.key)) {
      event.preventDefault();
      const column = Number(target.closest<HTMLElement>("[data-column-key]")?.dataset.columnKey);
      const block = columnBlock(column);
      const landed = stepColumns(block, event.key === "ArrowRight" ? 1 : -1);
      if (landed) {
        movedLineRef.current = { axis: "column", index: landed[block.indexOf(column)]! };
      }
      return;
    }
    const isPlain = !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (isPlain && (isRowHandle || isColumnHandle) && /^(Arrow(Up|Down|Left|Right)|Escape)$/.test(event.key)) {
      // The numbers are a column before the first, and the grips a row above the header: the arrows
      // move along them, and back into the cells, where Escape also returns.
      event.preventDefault();
      if (isRowHandle) {
        const row = Number(target.closest<HTMLElement>("[data-row]")?.dataset.row);
        if (event.key === "ArrowRight" || event.key === "Escape") {
          leaveHandle({ row, column: 0 });
        } else if (event.key !== "ArrowLeft") {
          const next = toRecord(toView(row) + (event.key === "ArrowDown" ? 1 : -1));
          if (next >= 1 && next !== row) {
            focusHandle({ axis: "row", index: next });
          }
        }
      } else {
        const column = Number(target.closest<HTMLElement>("[data-column-key]")?.dataset.columnKey);
        if (event.key === "ArrowDown" || event.key === "Escape") {
          leaveHandle({ row: 0, column });
        } else if (event.key !== "ArrowUp") {
          const next = column + (event.key === "ArrowRight" ? 1 : -1);
          if (next >= 0 && next < columnCount) {
            focusHandle({ axis: "column", index: next });
          }
        }
      }
      return;
    }
    if (isPlain && target === gridRef.current && !edit) {
      const { active } = table.read().selection;
      if (event.key === "ArrowLeft" && active.column === 0 && active.row > 0) {
        event.preventDefault();
        focusHandle({ axis: "row", index: active.row }, false);
        return;
      }
      if (event.key === "ArrowUp" && active.row === 0 && !isTouch) {
        event.preventDefault();
        focusHandle({ axis: "column", index: active.column }, false);
        return;
      }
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
        clearCells();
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
  // Where a press on a row's number started, to tell a click, which opens its menu, from a drag.
  // On a touch screen, the cell a press started on, which the tap selects, and whether it was the
  // only one selected, so the tap edits it.
  const pressRef = useRef<{
    x: number;
    y: number;
    isPlain: boolean;
    tapped?: { cell: CellPosition; wasActive: boolean };
  } | null>(null);

  // A finger resting on the grid opens the right-click menu, since iOS fires no contextmenu on touch.
  const longPressRef = useRef<(() => void) | null>(null);
  const longPressedRef = useRef(false);
  const cancelLongPress = useCallback(() => {
    longPressRef.current?.();
    longPressRef.current = null;
  }, []);
  useEffect(() => cancelLongPress, [cancelLongPress]);

  const startLongPress = (event: PointerEvent<HTMLDivElement>) => {
    cancelLongPress();
    const element = event.target as HTMLElement;
    const at = { x: event.clientX, y: event.clientY };
    const pointerId = event.pointerId;
    const handleMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId === pointerId && Math.hypot(move.clientX - at.x, move.clientY - at.y) > LONG_PRESS_SLOP_PX) {
        cancelLongPress();
      }
    };
    const handleEnd = (end: globalThis.PointerEvent) => {
      if (end.pointerId === pointerId) {
        cancelLongPress();
      }
    };
    const timer = window.setTimeout(() => {
      cancelLongPress();
      longPressedRef.current = true;
      openMenuAt(element, at);
    }, LONG_PRESS_MS);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    longPressRef.current = () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
    };
  };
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
    longPressedRef.current = false;
    const element = event.target as HTMLElement;
    if (event.button !== 0 || element.closest("textarea")) {
      return;
    }
    const isAdding = event.ctrlKey || event.metaKey;
    pressRef.current = { x: event.clientX, y: event.clientY, isPlain: !event.shiftKey && !isAdding };
    const isFinger = event.pointerType === "touch";
    const selectionHandle = element.closest<HTMLElement>("[data-selection-handle]");
    if (selectionHandle) {
      event.preventDefault();
      startSelectionDrag(event, selectionHandle.dataset.selectionHandle === "start" ? "start" : "end");
      return;
    }
    if (isFinger) {
      startLongPress(event);
    }
    if (element.closest("[data-fill-handle]")) {
      event.preventDefault();
      commitEdit();
      startFill(event);
      return;
    }
    const headerColumn = Number(element.closest<HTMLElement>("[data-column-key]")?.dataset.columnKey);
    if (element.closest("[data-column-resize]")) {
      event.preventDefault();
      commitEdit();
      startResize(headerColumn, event);
      return;
    }
    if (element.closest("[data-column-menu]") || element.closest("[data-column-handle]")) {
      commitEdit();
      // Pressing a column that is not selected selects it; pressing a selected one keeps the selection.
      if (!wholeColumns(table.read().selection, bounds).includes(headerColumn)) {
        table.select(selectColumns({ from: headerColumn, to: headerColumn }, bounds));
      }
      if (element.closest("[data-column-handle]")) {
        startColumnDrag(String(headerColumn), event);
      }
      return;
    }
    const handle = element.closest<HTMLElement>("[data-row-handle]");
    if (handle) {
      commitEdit();
      const row = Number(handle.closest<HTMLElement>("[data-row]")?.dataset.row);
      const state = table.read();
      const selected = wholeRows(state.selection, bounds);
      if (event.shiftKey) {
        table.select(selectRows({ from: state.selection.active.row, to: row }, bounds));
      } else if (isAdding) {
        table.select(addLinesToSelection(state.selection, { axis: "row", index: row }, bounds));
      } else if (!selected.includes(row)) {
        table.select(selectRows({ from: row, to: row }, bounds));
      }
      startDrag(String(row), event);
      return;
    }
    const cell = parseCellKey(element.closest<HTMLElement>("[data-cell]")?.dataset.cell);
    if (!cell) {
      return;
    }
    if (isFinger) {
      // A finger that drags scrolls, so the selection waits for the tap, which the click brings.
      // A second tap edits the cell the first one selected: the cell alone, or a header's column.
      const { selection: current } = table.read();
      const range = current.ranges.length === 1 ? rangeBounds(current.ranges[0]!) : null;
      const wasActive =
        !!range &&
        current.active.row === cell.row &&
        current.active.column === cell.column &&
        range.left === cell.column &&
        range.right === cell.column &&
        (cell.row === 0 || (range.top === cell.row && range.bottom === cell.row));
      pressRef.current = { ...pressRef.current, tapped: { cell, wasActive } };
      return;
    }
    event.preventDefault();
    commitEdit();
    focusGrid();
    const state = table.read();
    let next: TableSelection;
    if (cell.row === 0 && !event.shiftKey && !isAdding && !isTouch) {
      // A plain press on a header selects its column, its name the active cell so typing renames it,
      // and dragging it moves the column; a selected column keeps the selection, which moves with it.
      if (!wholeColumns(state.selection, bounds).includes(cell.column)) {
        table.select(selectColumns({ from: cell.column, to: cell.column }, bounds));
      } else if (state.selection.active.row !== 0 || state.selection.active.column !== cell.column) {
        table.select({ ...state.selection, active: cell });
      }
      startColumnDrag(String(cell.column), event);
      return;
    }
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

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const element = event.target as HTMLElement;
    const press = pressRef.current;
    // A click from the keyboard, Enter or Space on a focused button, has no press.
    const isClick =
      !press ||
      (press.isPlain &&
        Math.abs(event.clientX - press.x) < CLICK_SLOP_PX &&
        Math.abs(event.clientY - press.y) < CLICK_SLOP_PX);
    pressRef.current = null;
    // The click a long press ends with, where the browser fires one, is not a tap.
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    if (press?.tapped && isClick) {
      const { cell, wasActive } = press.tapped;
      commitEdit();
      focusGrid();
      if (wasActive) {
        startEdit({ cell, source: "cell" });
      } else {
        table.select(cell.row === 0 ? selectColumns({ from: cell.column, to: cell.column }, bounds) : selectCell(cell));
      }
      return;
    }
    const menuButton = element.closest<HTMLElement>("[data-column-menu]");
    if (menuButton) {
      const column = Number(menuButton.closest<HTMLElement>("[data-column-key]")?.dataset.columnKey);
      openColumnMenu(column, anchorOf(menuButton));
      return;
    }
    const handle = element.closest<HTMLElement>("[data-row-handle]");
    if (handle && isClick) {
      openRowMenu(Number(handle.closest<HTMLElement>("[data-row]")?.dataset.row), anchorOf(handle));
    }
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
      if (
        !isColumnWrapped(look, cell.column) &&
        (editRef.current?.cell.row !== cell.row || editRef.current.cell.column !== cell.column)
      ) {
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

  // Drawing

  const drawn = visibleWindow({ viewport, rowCount: shownCount, layout, overscan: OVERSCAN });
  const { active } = selection;
  const editedCell = edit?.source === "cell" ? edit.cell : null;
  // The active cell, the one edited, and the row dragged stay drawn when they scroll out of view, so
  // focus and the drag stay with them.
  const extraRows = [active.row, editedCell?.row ?? -1, drag ? Number(drag.key) : -1]
    .filter((row) => row >= 1 && isShown(row))
    .map(toView);
  const bodyRows = drawnIndexes(drawn.firstRow, drawn.lastRow, extraRows).map(toRecord);
  // Kept while the drawn columns stay the same, so a vertical scroll draws only the rows it brings in.
  const columnsKey = drawnIndexes(drawn.firstColumn, drawn.lastColumn, [
    active.column,
    editedCell?.column ?? -1,
    columnDrag ? Number(columnDrag.key) : -1,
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
  function columnName(column: number) {
    return rows[0]?.[column]?.trim() || t("csv.column", { column: column + 1 });
  }
  const activeValue = rows[active.row]?.[active.column] ?? "";
  const location =
    active.row === 0
      ? t("csv.headerLocation", { column: columnName(active.column) })
      : t("csv.location", { column: columnName(active.column), row: active.row });

  // The status bar's facts: the rows a filter leaves, and the selection's figures.
  const figures = useMemo(
    () => selectionFigures(rows, selection, { ...reading, isRowShown: isShown }),
    [isShown, reading, rows, selection],
  );
  const shownBody = shownCount - 1;
  const totalBody = rowCount - 1;
  const statusKey = `${view.isFiltered ? `${shownBody}/${totalBody}` : ""}|${
    figures ? `${figures.sum}/${figures.average}/${figures.count}` : ""
  }`;
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  useEffect(() => {
    onStatusChangeRef.current?.({
      rows: view.isFiltered ? { shown: shownBody, total: totalBody } : null,
      figures,
    });
    // Reported when what it says changes, not on every new object.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [statusKey]);
  useEffect(() => () => onStatusChangeRef.current?.(null), []);

  // The cell is edited where its value sits, so a number aligned right stays right while it is typed.
  const editedAlignment = editedCell
    ? cellAlignment(look, { cell: editedCell, value: edit?.original ?? "", reading })
    : "left";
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
      className={`text-text absolute inset-0 z-10 resize-none bg-transparent px-2 py-1.5 text-[13px] leading-5 outline-none ${EDITOR_ALIGN_CLASSES[editedAlignment]}`}
    />
  );

  /** The props every drawn row shares, which change only with the table, the selection, or find. */
  const rowProps = (row: number) => {
    const index = toView(row);
    return {
      row,
      top: rowTopOf(layout, index),
      height: rowHeightOf(layout, index),
      values: rows[row] ?? [],
      columns,
      columnLefts: lefts,
      width: gridWidth,
      gridId,
      selection,
      look,
      reading,
      activeColumn: active.row === row ? active.column : -1,
      isTouched: row > 0 && touchesRow(row),
      canDrag: !isTouch,
      foundKeys,
      currentMatchKey,
      columnDrag,
      lastColumn: columnCount - 1,
      isLastRow: index === shownCount - 1,
      ...(editedCell?.row === row ? { editor: cellEditor, editorColumn: editedCell.column } : {}),
    };
  };

  // The fill handle sits on the selection's bottom-right corner, and a fill's reach is outlined.
  const fillSource = selection.ranges.length === 1 && !edit && !isTouch ? rangeBounds(selection.ranges[0]!) : null;
  const fillCorner = fillSource &&
    isShown(fillSource.bottom) && {
      x: ROW_NUMBER_WIDTH_PX + lefts[fillSource.right + 1]!,
      y: rowTopOf(layout, toView(fillSource.bottom) + 1),
    };
  const fillOutline = fillTarget && {
    left: ROW_NUMBER_WIDTH_PX + lefts[fillTarget.left]!,
    top: rowTopOf(layout, toView(fillTarget.top)),
    width: lefts[fillTarget.right + 1]! - lefts[fillTarget.left]!,
    height: rowTopOf(layout, toView(fillTarget.bottom) + 1) - rowTopOf(layout, toView(fillTarget.top)),
  };

  // On a touch screen, handles at the selection's top-left and bottom-right corners extend it.
  const touchRange =
    isTouch && !edit && selection.ranges.length === 1 ? toViewBounds(rangeBounds(selection.ranges[0]!)) : null;
  const selectionHandles = touchRange && {
    start: { x: ROW_NUMBER_WIDTH_PX + lefts[touchRange.left]!, y: rowTopOf(layout, touchRange.top) },
    end: { x: ROW_NUMBER_WIDTH_PX + lefts[touchRange.right + 1]!, y: rowTopOf(layout, touchRange.bottom + 1) },
  };

  const alignButton = (align: Alignment, label: string, icon: ReactNode) => (
    <button
      key={align}
      type="button"
      aria-pressed={alignment === align}
      aria-label={label}
      title={label}
      onClick={() => {
        operations.align(align);
        focusGrid();
      }}
      className="icon-button text-text-muted size-7 text-[15px]"
    >
      {icon}
    </button>
  );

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
        actions={
          <>
            {alignButton(
              "left",
              t("commands.table.alignLeft"),
              <i className="ic-text-align-start" aria-hidden="true" />,
            )}
            {alignButton(
              "center",
              t("commands.table.alignCenter"),
              <i className="ic-text-align-center" aria-hidden="true" />,
            )}
            {alignButton(
              "right",
              t("commands.table.alignRight"),
              <i className="ic-text-align-end" aria-hidden="true" />,
            )}
            <button
              type="button"
              aria-pressed={isSelectionWrapped}
              aria-label={t("commands.table.wrapText")}
              title={t("commands.table.wrapText")}
              onClick={() => {
                operations.toggleWrap();
                focusGrid();
              }}
              className="icon-button text-text-muted size-7 text-[15px]"
            >
              <i className="ic-wrap-text" aria-hidden="true" />
            </button>
          </>
        }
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
            onClick={handleClick}
            onDoubleClick={(event) => {
              const element = event.target as HTMLElement;
              if (element.closest("[data-column-resize]")) {
                fitColumn(Number(element.closest<HTMLElement>("[data-column-key]")?.dataset.columnKey), bodyRows);
                return;
              }
              if (element.closest("button")) {
                return;
              }
              const cell = parseCellKey(element.closest<HTMLElement>("[data-cell]")?.dataset.cell);
              if (cell) {
                table.select(selectCell(cell));
                startEdit({ cell, source: "cell" });
              }
            }}
            onContextMenu={handleContextMenu}
            className="csv-grid absolute top-0 left-0 text-[13px] outline-none select-none [-webkit-touch-callout:none]"
            style={{ width: gridWidth, height: gridHeight }}
          >
            <GridRow {...rowProps(0)} touchedColumns={touchedColumns} filteredColumns={filteredColumns} />
            {bodyRows.map((row) => {
              const isDragged = drag?.key === String(row);
              const index = toView(row);
              return (
                <GridRow
                  key={row}
                  {...rowProps(row)}
                  isReorderable={(index >= drawn.firstRow && index <= drawn.lastRow) || isDragged}
                  isDragged={isDragged}
                  offset={drag?.offsets[String(row)]}
                  isSliding={!!drag && (!isDragged || drag.isSettling)}
                />
              );
            })}
            {fillCorner && (
              <div
                data-fill-handle
                title={t("csv.fill")}
                aria-hidden="true"
                className="bg-primary border-frame absolute z-[4] size-2 cursor-crosshair rounded-[1px] border"
                style={{ left: fillCorner.x - 4, top: fillCorner.y - 4 }}
              />
            )}
            {selectionHandles &&
              (["start", "end"] as const).map((corner) => (
                // A finger's target, 28px, around a 12px dot; touch-none keeps the drag from scrolling.
                <div
                  key={corner}
                  data-selection-handle={corner}
                  aria-hidden="true"
                  className="absolute z-[4] grid size-7 touch-none place-items-center"
                  style={{ left: selectionHandles[corner].x - 14, top: selectionHandles[corner].y - 14 }}
                >
                  <span className="bg-primary border-frame size-3 rounded-full border-2" />
                </div>
              ))}
            {fillOutline && (
              <div
                aria-hidden="true"
                className="border-primary pointer-events-none absolute z-[4] border border-dashed"
                style={fillOutline}
              />
            )}
          </div>
          <div className="sticky top-0 z-20" style={{ marginLeft: gridWidth, width: ADD_COLUMN_WIDTH_PX }}>
            <div className="grid place-items-center" style={{ height: layout.headerHeight }}>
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
      {menu && (
        <Menu
          label={menu.label}
          items={menu.items}
          x={menu.x}
          y={menu.y}
          returnFocusTo={menu.returnFocusTo}
          onClose={() => setMenu(null)}
        />
      )}
      {filterPanel && filterValues && (
        <FilterPanel
          columnName={columnName(filterPanel.column)}
          values={filterValues.values}
          isComplete={filterValues.isComplete}
          filter={view.filters.get(filterPanel.column) ?? { contains: "", hidden: new Set<string>() }}
          onChange={(next: ColumnFilter) => view.setFilter(filterPanel.column, next)}
          onClose={closeFilter}
          x={filterPanel.x}
          y={filterPanel.y}
        />
      )}
    </div>
  );
}
