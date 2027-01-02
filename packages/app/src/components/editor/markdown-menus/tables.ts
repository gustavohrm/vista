import type { Node, Schema } from "@milkdown/prose/model";
import { TextSelection, type Command, type EditorState } from "@milkdown/prose/state";

/**
 * A GFM table's commands, by the table's position and a row or column's index. A GFM table is a
 * header row and at least one row under it, every row with a cell for each column, and no cell
 * spanning two; so each command rebuilds the table's rows rather than reaching for the general
 * table commands, which reckon with spans GFM can't write. Row 0 is the header, which GFM requires,
 * so it is never moved or deleted, and no row goes above it.
 */

export type ColumnAlignment = "left" | "center" | "right";

/** Where a cell is: its table's position, and its row and column. */
export interface CellPlace {
  table: number;
  row: number;
  column: number;
}

/**
 * The cell at `pos`, or null when `pos` isn't in a table's cell.
 *
 * @param state - The editor's state.
 * @param pos - A position in the document.
 */
export function cellAt(state: EditorState, pos: number): CellPlace | null {
  const $pos = state.doc.resolve(pos);
  for (let depth = $pos.depth; depth >= 2; depth--) {
    if ($pos.node(depth - 2).type.name === "table" && isCell($pos.node(depth))) {
      return { table: $pos.before(depth - 2), row: $pos.index(depth - 2), column: $pos.index(depth - 1) };
    }
  }
  return null;
}

function isCell(node: Node): boolean {
  return node.type.name === "table_cell" || node.type.name === "table_header";
}

/** The table at `pos`, as its rows of cells, or null when there is none there. */
function rowsOf(state: EditorState, pos: number): Node[][] | null {
  const table = state.doc.nodeAt(pos);
  if (table?.type.name !== "table") {
    return null;
  }
  const rows: Node[][] = [];
  table.forEach((row) => {
    const cells: Node[] = [];
    row.forEach((cell) => cells.push(cell));
    rows.push(cells);
  });
  return rows;
}

/** An empty cell for row `row`, aligned as `alignment`. */
function emptyCell(schema: Schema, row: number, alignment: unknown): Node {
  const type = row === 0 ? schema.nodes.table_header! : schema.nodes.table_cell!;
  return type.createAndFill({ alignment })!;
}

/** The cell with its alignment set, so a column's cells agree with its header, as the delimiter row writes it. */
function aligned(cell: Node, row: number, alignment: unknown): Node {
  const schema = cell.type.schema;
  const type = row === 0 ? schema.nodes.table_header! : schema.nodes.table_cell!;
  return type.create({ ...cell.attrs, alignment }, cell.content, cell.marks);
}

/**
 * Writes the rows back as the table at `pos`, with the cursor in the cell at `focus`, as after a
 * change made from a handle the user is looking at.
 */
function rewrite(pos: number, rows: Node[][], focus: { row: number; column: number }): Command {
  return (state, dispatch) => {
    const table = state.doc.nodeAt(pos)!;
    const { schema } = state;
    const built = rows.map((cells, index) =>
      (index === 0 ? schema.nodes.table_header_row! : schema.nodes.table_row!).create(
        null,
        cells.map((cell, column) => aligned(cell, index, rows[0]![column]!.attrs.alignment)),
      ),
    );
    const next = table.type.create(table.attrs, built, table.marks);
    if (!next.type.validContent(next.content)) {
      return false;
    }
    if (dispatch) {
      const tr = state.tr.replaceWith(pos, pos + table.nodeSize, next);
      let at = pos + 1;
      for (let index = 0; index < focus.row; index++) {
        at += next.child(index).nodeSize;
      }
      at += 1;
      const row = next.child(focus.row);
      for (let index = 0; index < focus.column; index++) {
        at += row.child(index).nodeSize;
      }
      // Inside the cell's paragraph, at its end.
      at += row.child(focus.column).content.size;
      dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at), -1)).scrollIntoView());
    }
    return true;
  };
}

function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/**
 * Inserts an empty row as row `index`, its cells aligned as their columns are. Row 0 is the
 * header's, so `index` is 1 or more.
 *
 * @param table - The table's position.
 * @param index - The row the new row becomes.
 */
export function insertRow(table: number, index: number): Command {
  return (state, dispatch) => {
    const rows = rowsOf(state, table);
    if (!rows || index < 1 || index > rows.length) {
      return false;
    }
    const row = rows[0]!.map((header) => emptyCell(state.schema, index, header.attrs.alignment));
    return rewrite(table, rows.toSpliced(index, 0, row), { row: index, column: 0 })(state, dispatch);
  };
}

/**
 * Moves row `from` to `to`. Neither is the header's.
 *
 * @param table - The table's position.
 * @param from - The row moved.
 * @param to - The row it becomes.
 */
export function moveRow(table: number, from: number, to: number): Command {
  return (state, dispatch) => {
    const rows = rowsOf(state, table);
    if (!rows || from < 1 || to < 1 || from >= rows.length || to >= rows.length || from === to) {
      return false;
    }
    return rewrite(table, moved(rows, from, to), { row: to, column: 0 })(state, dispatch);
  };
}

/**
 * Deletes row `index`, which isn't the header's or the only row under it, as GFM requires both.
 *
 * @param table - The table's position.
 * @param index - The row deleted.
 */
export function deleteRow(table: number, index: number): Command {
  return (state, dispatch) => {
    const rows = rowsOf(state, table);
    if (!rows || index < 1 || index >= rows.length || rows.length <= 2) {
      return false;
    }
    const focus = { row: Math.min(index, rows.length - 2), column: 0 };
    return rewrite(table, rows.toSpliced(index, 1), focus)(state, dispatch);
  };
}

/**
 * Inserts an empty column as column `index`, with no alignment of its own.
 *
 * @param table - The table's position.
 * @param index - The column the new column becomes.
 */
export function insertColumn(table: number, index: number): Command {
  return (state, dispatch) => {
    const rows = rowsOf(state, table);
    if (!rows || index < 0 || index > rows[0]!.length) {
      return false;
    }
    const next = rows.map((cells, row) => cells.toSpliced(index, 0, emptyCell(state.schema, row, null)));
    return rewrite(table, next, { row: 0, column: index })(state, dispatch);
  };
}

/**
 * Moves column `from` to `to`, with its alignment.
 *
 * @param table - The table's position.
 * @param from - The column moved.
 * @param to - The column it becomes.
 */
export function moveColumn(table: number, from: number, to: number): Command {
  return (state, dispatch) => {
    const rows = rowsOf(state, table);
    const count = rows?.[0]!.length ?? 0;
    if (!rows || from < 0 || to < 0 || from >= count || to >= count || from === to) {
      return false;
    }
    return rewrite(
      table,
      rows.map((cells) => moved(cells, from, to)),
      { row: 0, column: to },
    )(state, dispatch);
  };
}

/**
 * Deletes column `index`, which isn't the table's only one.
 *
 * @param table - The table's position.
 * @param index - The column deleted.
 */
export function deleteColumn(table: number, index: number): Command {
  return (state, dispatch) => {
    const rows = rowsOf(state, table);
    const count = rows?.[0]!.length ?? 0;
    if (!rows || index < 0 || index >= count || count <= 1) {
      return false;
    }
    const focus = { row: 0, column: Math.min(index, count - 2) };
    return rewrite(
      table,
      rows.map((cells) => cells.toSpliced(index, 1)),
      focus,
    )(state, dispatch);
  };
}

/**
 * Aligns column `index`, in every one of its cells and so in the delimiter row Save writes.
 *
 * @param table - The table's position.
 * @param index - The column aligned.
 * @param alignment - How its text is aligned.
 */
export function alignColumn(table: number, index: number, alignment: ColumnAlignment): Command {
  return (state, dispatch) => {
    const rows = rowsOf(state, table);
    if (!rows || index < 0 || index >= rows[0]!.length) {
      return false;
    }
    const header = rows[0]!;
    const next = [
      header.with(index, header[index]!.type.create({ ...header[index]!.attrs, alignment }, header[index]!.content)),
      ...rows.slice(1),
    ];
    return rewrite(table, next, { row: 0, column: index })(state, dispatch);
  };
}

/**
 * The alignment column `index` is written with, or null when it has none.
 *
 * @param state - The editor's state.
 * @param table - The table's position.
 * @param index - The column.
 */
export function columnAlignment(state: EditorState, table: number, index: number): ColumnAlignment | null {
  const value = rowsOf(state, table)?.[0]?.[index]?.attrs.alignment as unknown;
  return value === "left" || value === "center" || value === "right" ? value : null;
}

/**
 * How many rows, the header's among them, and columns the table at `table` has.
 *
 * @param state - The editor's state.
 * @param table - The table's position.
 */
export function tableSize(state: EditorState, table: number): { rows: number; columns: number } {
  const rows = rowsOf(state, table);
  return { rows: rows?.length ?? 0, columns: rows?.[0]?.length ?? 0 };
}
