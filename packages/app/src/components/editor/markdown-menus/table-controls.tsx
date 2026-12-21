import type { Command } from "@milkdown/prose/state";
import type { EditorView } from "@milkdown/prose/view";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { t } from "../../../i18n";
import { Tooltip } from "../../feedback/tooltip";
import { Menu, MENU_SEPARATOR, type MenuEntry } from "../../menu/menu";
import {
  alignColumn,
  cellAt,
  columnAlignment,
  deleteColumn,
  deleteRow,
  insertColumn,
  insertRow,
  moveColumn,
  moveRow,
  tableSize,
  type CellPlace,
} from "./tables";

/** Marks the controls' elements, so the pointer moving onto them keeps them shown. */
const CONTROLS_ATTRIBUTE = "data-table-controls";
/** The size of a handle, in pixels, centred on the table's edge. */
const HANDLE_PX = 20;
/** The thickness of a +, in pixels, beside the table. */
const ADD_PX = 16;
/** How far the pointer moves before a press on a handle becomes a drag, in pixels. */
const DRAG_THRESHOLD_PX = 4;

interface OpenTableMenu {
  kind: "row" | "column";
  place: CellPlace;
  x: number;
  y: number;
  returnTo: HTMLElement;
}

interface TableDrag {
  kind: "row" | "column";
  table: number;
  from: number;
  to: number;
  isMoving: boolean;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function toLocal(column: HTMLElement, box: Box): Box {
  const origin = column.getBoundingClientRect();
  return {
    left: box.left - origin.left,
    top: box.top - origin.top,
    right: box.right - origin.left,
    bottom: box.bottom - origin.top,
  };
}

/** The table element of the table at `pos`, however its node is drawn. */
function tableElement(view: EditorView, pos: number): HTMLTableElement | null {
  const dom = view.nodeDOM(pos);
  if (dom instanceof HTMLTableElement) {
    return dom;
  }
  return dom instanceof HTMLElement ? dom.querySelector("table") : null;
}

function placeOfCell(view: EditorView, cell: Element): CellPlace | null {
  try {
    return cellAt(view.state, view.posAtDOM(cell, 0));
  } catch {
    return null;
  }
}

/**
 * The row or column the pointer is over, by the middle of each, kept clear of the header row.
 *
 * @param boxes - Each row or column's box, in order.
 * @param at - The pointer's coordinate along the rows or columns.
 * @param first - The first index a row or column may move to.
 */
function indexAt(boxes: readonly { start: number; end: number }[], at: number, first: number): number {
  let index = first;
  for (let candidate = first; candidate < boxes.length; candidate++) {
    if (at >= (boxes[candidate]!.start + boxes[candidate]!.end) / 2 || candidate === first) {
      index = candidate;
    }
    if (at < boxes[candidate]!.end) {
      break;
    }
  }
  return index;
}

interface TableControlsProps {
  view: EditorView;
  /** The note's column, which the controls are laid out over. */
  column: HTMLElement;
}

/**
 * The handles of the table the pointer is over, or the cursor is in: a handle on the row's left
 * edge and the column's top edge, each opening its menu and dragged to move its row or column,
 * and a + at the table's right edge and under its last row.
 *
 * @param props - The editor, and the column it is laid out in.
 * @returns The controls, or nothing outside a table.
 */
export function TableControls({ view, column }: TableControlsProps) {
  const [hoveredCell, setHoveredCell] = useState<Element | null>(null);
  const [menu, setMenu] = useState<OpenTableMenu | null>(null);
  const [drag, setDrag] = useState<TableDrag | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const handleOver = (event: MouseEvent) => {
      const target = event.target as Element;
      if (target.closest?.(`[${CONTROLS_ATTRIBUTE}]`)) {
        return;
      }
      const cell = view.dom.contains(target) ? target.closest?.("td, th") : null;
      setHoveredCell(cell ?? null);
    };
    const handleLeave = () => setHoveredCell(null);
    column.addEventListener("mouseover", handleOver);
    column.addEventListener("mouseleave", handleLeave);
    return () => {
      column.removeEventListener("mouseover", handleOver);
      column.removeEventListener("mouseleave", handleLeave);
    };
  }, [column, view]);

  const { state } = view;
  let place: CellPlace | null = null;
  if (menu) {
    place = menu.place;
  } else if (drag) {
    place = {
      table: drag.table,
      row: drag.kind === "row" ? drag.from : 0,
      column: drag.kind === "column" ? drag.from : 0,
    };
  } else if (hoveredCell?.isConnected && view.dom.contains(hoveredCell)) {
    place = placeOfCell(view, hoveredCell);
  } else if (view.hasFocus()) {
    place = cellAt(state, state.selection.from);
  }
  const tableDom = place && tableElement(view, place.table);
  if (!place || !tableDom || state.doc.nodeAt(place.table)?.type.name !== "table") {
    return null;
  }
  const { rows, columns } = tableSize(state, place.table);
  if (place.row >= rows || place.column >= columns) {
    return null;
  }
  const table = place.table;
  const tableBox = toLocal(column, tableDom.getBoundingClientRect());
  const rowDom = tableDom.rows[place.row];
  const cellDom = rowDom?.cells[place.column];
  if (!rowDom || !cellDom) {
    return null;
  }
  const rowBox = toLocal(column, rowDom.getBoundingClientRect());
  const cellBox = toLocal(column, cellDom.getBoundingClientRect());

  const run = (command: Command) => {
    command(view.state, view.dispatch, view);
    view.focus();
  };
  const can = (command: Command) => command(view.state);

  const openMenu = (kind: OpenTableMenu["kind"], button: HTMLElement) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const rect = button.getBoundingClientRect();
    setMenu({ kind, place: place!, x: rect.left, y: rect.bottom + 4, returnTo: button });
  };

  const menuItems = (open: OpenTableMenu): MenuEntry[] => {
    const { row, column: col } = open.place;
    if (open.kind === "row") {
      return [
        {
          id: "insertRowAbove",
          label: t("markdown.table.insertRowAbove"),
          icon: <i className="ic-between-horizontal-start" aria-hidden="true" />,
          disabled: !can(insertRow(table, row)),
          onSelect: () => run(insertRow(table, row)),
        },
        {
          id: "insertRowBelow",
          label: t("markdown.table.insertRowBelow"),
          icon: <i className="ic-between-horizontal-end" aria-hidden="true" />,
          onSelect: () => run(insertRow(table, row + 1)),
        },
        MENU_SEPARATOR,
        {
          id: "moveUp",
          label: t("markdown.table.moveUp"),
          icon: <i className="ic-arrow-up" aria-hidden="true" />,
          disabled: !can(moveRow(table, row, row - 1)),
          onSelect: () => run(moveRow(table, row, row - 1)),
        },
        {
          id: "moveDown",
          label: t("markdown.table.moveDown"),
          icon: <i className="ic-arrow-down" aria-hidden="true" />,
          disabled: !can(moveRow(table, row, row + 1)),
          onSelect: () => run(moveRow(table, row, row + 1)),
        },
        MENU_SEPARATOR,
        {
          id: "deleteRow",
          label: t("markdown.table.deleteRow"),
          icon: <i className="ic-trash-2" aria-hidden="true" />,
          destructive: true,
          disabled: !can(deleteRow(table, row)),
          onSelect: () => run(deleteRow(table, row)),
        },
      ];
    }
    const alignment = columnAlignment(view.state, table, col);
    return [
      {
        id: "insertColumnLeft",
        label: t("markdown.table.insertColumnLeft"),
        icon: <i className="ic-between-vertical-start" aria-hidden="true" />,
        onSelect: () => run(insertColumn(table, col)),
      },
      {
        id: "insertColumnRight",
        label: t("markdown.table.insertColumnRight"),
        icon: <i className="ic-between-vertical-end" aria-hidden="true" />,
        onSelect: () => run(insertColumn(table, col + 1)),
      },
      MENU_SEPARATOR,
      {
        id: "moveLeft",
        label: t("markdown.table.moveLeft"),
        icon: <i className="ic-arrow-left" aria-hidden="true" />,
        disabled: !can(moveColumn(table, col, col - 1)),
        onSelect: () => run(moveColumn(table, col, col - 1)),
      },
      {
        id: "moveRight",
        label: t("markdown.table.moveRight"),
        icon: <i className="ic-arrow-right" aria-hidden="true" />,
        disabled: !can(moveColumn(table, col, col + 1)),
        onSelect: () => run(moveColumn(table, col, col + 1)),
      },
      MENU_SEPARATOR,
      {
        id: "alignLeft",
        label: t("markdown.table.alignLeft"),
        icon: <i className="ic-text-align-start" aria-hidden="true" />,
        checked: alignment === "left",
        onSelect: () => run(alignColumn(table, col, "left")),
      },
      {
        id: "alignCenter",
        label: t("markdown.table.alignCenter"),
        icon: <i className="ic-text-align-center" aria-hidden="true" />,
        checked: alignment === "center",
        onSelect: () => run(alignColumn(table, col, "center")),
      },
      {
        id: "alignRight",
        label: t("markdown.table.alignRight"),
        icon: <i className="ic-text-align-end" aria-hidden="true" />,
        checked: alignment === "right",
        onSelect: () => run(alignColumn(table, col, "right")),
      },
      MENU_SEPARATOR,
      {
        id: "deleteColumn",
        label: t("markdown.table.deleteColumn"),
        icon: <i className="ic-trash-2" aria-hidden="true" />,
        destructive: true,
        disabled: !can(deleteColumn(table, col)),
        onSelect: () => run(deleteColumn(table, col)),
      },
    ];
  };

  // Dragging a handle moves its row or column to where the pointer lets go of it.
  const startDrag = (kind: TableDrag["kind"], event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) {
      return;
    }
    suppressClickRef.current = false;
    const from = kind === "row" ? place!.row : place!.column;
    // The header row isn't moved, and no row moves into its place.
    if (kind === "row" && from === 0) {
      return;
    }
    const start = kind === "row" ? event.clientY : event.clientX;
    let current: TableDrag = { kind, table, from, to: from, isMoving: false };
    const boxes = () =>
      kind === "row"
        ? [...tableDom.rows].map((row) => {
            const rect = row.getBoundingClientRect();
            return { start: rect.top, end: rect.bottom };
          })
        : [...(tableDom.rows[0]?.cells ?? [])].map((cell) => {
            const rect = cell.getBoundingClientRect();
            return { start: rect.left, end: rect.right };
          });
    const handleMove = (move: PointerEvent) => {
      const at = kind === "row" ? move.clientY : move.clientX;
      if (!current.isMoving && Math.abs(at - start) < DRAG_THRESHOLD_PX) {
        return;
      }
      current = { ...current, isMoving: true, to: indexAt(boxes(), at, kind === "row" ? 1 : 0) };
      setDrag(current);
    };
    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      setDrag(null);
      if (!current.isMoving) {
        return;
      }
      suppressClickRef.current = true;
      if (current.to !== current.from) {
        run(kind === "row" ? moveRow(table, current.from, current.to) : moveColumn(table, current.from, current.to));
      }
    };
    const handleCancel = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      setDrag(null);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
  };

  // Where a dragged row or column would go: a line across the table at its edge.
  let dropLine: Box | null = null;
  if (drag?.isMoving) {
    if (drag.kind === "row") {
      const target = tableDom.rows[drag.to];
      const box = target && toLocal(column, target.getBoundingClientRect());
      const y = box ? (drag.to > drag.from ? box.bottom : box.top) : null;
      dropLine = y === null ? null : { left: tableBox.left, right: tableBox.right, top: y - 1, bottom: y + 1 };
    } else {
      const target = tableDom.rows[0]?.cells[drag.to];
      const box = target && toLocal(column, target.getBoundingClientRect());
      const x = box ? (drag.to > drag.from ? box.right : box.left) : null;
      dropLine = x === null ? null : { left: x - 1, right: x + 1, top: tableBox.top, bottom: tableBox.bottom };
    }
  }

  const handleClass =
    "icon-button flex size-full cursor-grab items-center justify-center rounded border border-line bg-frame text-[13px] active:cursor-grabbing";
  const addClass = "icon-button flex size-full items-center justify-center rounded text-[13px]";
  // Each control is placed by a box of its own: the tooltip around it is positioned, so the
  // control can't be placed against the column itself.
  const boxClass = "absolute z-10 flex";
  const tooltipClass = "flex size-full";

  return (
    <div {...{ [CONTROLS_ATTRIBUTE]: "" }}>
      <div
        className={boxClass}
        style={{
          left: (cellBox.left + cellBox.right) / 2 - HANDLE_PX / 2,
          top: tableBox.top - HANDLE_PX / 2,
          width: HANDLE_PX,
          height: HANDLE_PX / 1.5,
        }}
      >
        <Tooltip text={t("markdown.table.columnOptions")} position="top" className={tooltipClass}>
          {(bubbleId) => (
            <button
              type="button"
              aria-label={t("markdown.table.columnOptions")}
              aria-describedby={bubbleId}
              aria-haspopup="menu"
              aria-expanded={menu?.kind === "column" || undefined}
              className={handleClass}
              onPointerDown={(event) => startDrag("column", event)}
              onClick={(event) => openMenu("column", event.currentTarget)}
            >
              <i className="ic-grip-horizontal" aria-hidden="true" />
            </button>
          )}
        </Tooltip>
      </div>
      <div
        className={boxClass}
        style={{
          left: tableBox.left - HANDLE_PX / 3,
          top: (rowBox.top + rowBox.bottom) / 2 - HANDLE_PX / 2,
          width: HANDLE_PX / 1.5,
          height: HANDLE_PX,
        }}
      >
        <Tooltip text={t("markdown.table.rowOptions")} position="left" className={tooltipClass}>
          {(bubbleId) => (
            <button
              type="button"
              aria-label={t("markdown.table.rowOptions")}
              aria-describedby={bubbleId}
              aria-haspopup="menu"
              aria-expanded={menu?.kind === "row" || undefined}
              className={handleClass}
              onPointerDown={(event) => startDrag("row", event)}
              onClick={(event) => openMenu("row", event.currentTarget)}
            >
              <i className="ic-grip-vertical" aria-hidden="true" />
            </button>
          )}
        </Tooltip>
      </div>
      <div
        className={boxClass}
        style={{
          left: tableBox.right + 4,
          top: tableBox.top,
          width: ADD_PX,
          height: tableBox.bottom - tableBox.top,
        }}
      >
        <Tooltip text={t("markdown.table.addColumn")} position="right" className={tooltipClass}>
          {(bubbleId) => (
            <button
              type="button"
              aria-label={t("markdown.table.addColumn")}
              aria-describedby={bubbleId}
              className={addClass}
              onClick={() => run(insertColumn(table, columns))}
            >
              <i className="ic-plus" aria-hidden="true" />
            </button>
          )}
        </Tooltip>
      </div>
      <div
        className={boxClass}
        style={{
          left: tableBox.left,
          top: tableBox.bottom + 4,
          width: tableBox.right - tableBox.left,
          height: ADD_PX,
        }}
      >
        <Tooltip text={t("markdown.table.addRow")} position="bottom" className={tooltipClass}>
          {(bubbleId) => (
            <button
              type="button"
              aria-label={t("markdown.table.addRow")}
              aria-describedby={bubbleId}
              className={addClass}
              onClick={() => run(insertRow(table, rows))}
            >
              <i className="ic-plus" aria-hidden="true" />
            </button>
          )}
        </Tooltip>
      </div>
      {dropLine && (
        <div
          aria-hidden="true"
          className="bg-primary pointer-events-none absolute z-10"
          style={{
            left: dropLine.left,
            top: dropLine.top,
            width: dropLine.right - dropLine.left,
            height: dropLine.bottom - dropLine.top,
          }}
        />
      )}
      {menu && (
        <Menu
          key={menu.kind}
          label={menu.kind === "row" ? t("markdown.table.rowOptions") : t("markdown.table.columnOptions")}
          items={menuItems(menu)}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          returnFocusTo={menu.returnTo}
        />
      )}
    </div>
  );
}
