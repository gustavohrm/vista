import { lift, setBlockType, wrapIn } from "@milkdown/prose/commands";
import { Fragment, type Node, type Schema } from "@milkdown/prose/model";
import { liftListItem, wrapInList } from "@milkdown/prose/schema-list";
import {
  NodeSelection,
  Selection,
  TextSelection,
  type Command,
  type EditorState,
  type Transaction,
} from "@milkdown/prose/state";

/** A block the insert menu adds, or the block menu turns another into. */
export type BlockKind =
  | "text"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "quote"
  | "callout"
  | "toggle"
  | "codeBlock"
  | "mathBlock"
  | "table"
  | "image"
  | "divider";

/** The kinds **Turn into** offers: the insert menu's blocks that hold the text of the block they replace. */
export const TEXT_BLOCK_KINDS = [
  "text",
  "heading1",
  "heading2",
  "heading3",
  "bulletList",
  "orderedList",
  "taskList",
  "quote",
  "codeBlock",
] as const satisfies readonly BlockKind[];

export type TextBlockKind = (typeof TEXT_BLOCK_KINDS)[number];

/** A block of the note: a node that the handle moves, the block menu changes, and the **+** adds after. */
export interface Block {
  /** The position just before the node. */
  pos: number;
  node: Node;
}

const LISTS = new Set(["bullet_list", "ordered_list"]);
/** The marker a new bulleted list is written with: the one its Markdown shortcut shows. */
const BULLET = "-";
const HEADING_LEVELS = { heading1: 1, heading2: 2, heading3: 3 } as const;

/**
 * Finds the block a position is in: a node at the top of the note, except that in a list it is the
 * list item, with its nested items, and in a nested list the nested item. A footnote's definition
 * isn't a block.
 *
 * @param state - The editor's state.
 * @param pos - A position in the note, such as the cursor's.
 * @returns The block, or null where there is none.
 */
export function blockAt(state: EditorState, pos: number): Block | null {
  const $pos = state.doc.resolve(pos);
  if ($pos.depth === 0) {
    const node = $pos.nodeAfter;
    return node && isBlockNode(node) ? { pos, node } : null;
  }
  let depth = 1;
  for (;;) {
    const node = $pos.node(depth);
    if (!LISTS.has(node.type.name) || $pos.depth < depth + 1) {
      break;
    }
    depth += 1;
    if ($pos.depth >= depth + 1 && LISTS.has($pos.node(depth + 1).type.name)) {
      depth += 1;
      continue;
    }
    break;
  }
  const node = $pos.node(depth);
  return isBlockNode(node) ? { pos: $pos.before(depth), node } : null;
}

function isBlockNode(node: Node): boolean {
  return node.type.name !== "footnote_definition";
}

/**
 * Names what the block at `at` is, as **Turn into** lists it.
 *
 * @param state - The editor's state.
 * @param at - The position of the block, as {@link blockAt} gives it.
 * @returns Its kind, or null for a block **Turn into** doesn't list, such as a table or a fourth-level heading.
 */
export function blockKind(state: EditorState, at: number): TextBlockKind | null {
  const node = state.doc.nodeAt(at);
  switch (node?.type.name) {
    case "paragraph":
      return "text";
    case "heading":
      return (["heading1", "heading2", "heading3"] as const)[Number(node.attrs.level) - 1] ?? null;
    case "list_item":
      if (node.attrs.checked !== null && node.attrs.checked !== undefined) {
        return "taskList";
      }
      return state.doc.resolve(at).parent.type.name === "ordered_list" ? "orderedList" : "bulletList";
    case "blockquote":
      return "quote";
    case "code_block":
      return "codeBlock";
    default:
      return null;
  }
}

/** The block starting at `at`, or the one the cursor is in when `at` is not given. */
function resolveBlock(state: EditorState, at: number | undefined): Block | null {
  if (at === undefined) {
    return blockAt(state, state.selection.from);
  }
  const node = state.doc.nodeAt(at);
  return node ? { pos: at, node } : null;
}

/**
 * Moves a block to another place among its siblings, with the cursor in it.
 *
 * @param at - The position of the block, as {@link blockAt} gives it.
 * @param toIndex - Its place among its siblings once moved.
 */
export function moveBlockTo(at: number, toIndex: number): Command {
  return (state, dispatch) => moveResolvedBlock(state, resolveBlock(state, at), toIndex, dispatch);
}

/**
 * Moves the block the cursor is in, or the one at `at`, one place up or down among its siblings.
 *
 * @param direction - -1 to move it up, 1 to move it down.
 * @param at - The position of the block; the cursor's block when not given.
 */
export function moveBlock(direction: -1 | 1, at?: number): Command {
  return (state, dispatch) => {
    const block = resolveBlock(state, at);
    if (!block) {
      return false;
    }
    return moveResolvedBlock(state, block, state.doc.resolve(block.pos).index() + direction, dispatch);
  };
}

function moveResolvedBlock(
  state: EditorState,
  block: Block | null,
  toIndex: number,
  dispatch: ((tr: Transaction) => void) | undefined,
): boolean {
  if (!block) {
    return false;
  }
  const $block = state.doc.resolve(block.pos);
  const parent = $block.parent;
  const from = $block.index();
  if (toIndex === from || toIndex < 0 || toIndex >= parent.childCount || !isBlockNode(parent.child(toIndex))) {
    return false;
  }
  if (dispatch) {
    let insertAt = $block.start();
    for (let index = 0, passed = 0; passed < toIndex; index += 1) {
      if (index !== from) {
        insertAt += parent.child(index).nodeSize;
        passed += 1;
      }
    }
    const end = block.pos + block.node.nodeSize;
    const { selection } = state;
    const isInside = selection.from >= block.pos && selection.to <= end;
    const tr = state.tr.delete(block.pos, end).insert(insertAt, block.node);
    if (selection instanceof NodeSelection && selection.from === block.pos) {
      tr.setSelection(NodeSelection.create(tr.doc, insertAt));
    } else {
      const offset = isInside ? selection.head - block.pos : 1;
      tr.setSelection(Selection.near(tr.doc.resolve(insertAt + offset)));
    }
    dispatch(tr.scrollIntoView());
  }
  return true;
}

/**
 * Puts a copy of the block the cursor is in, or of the one at `at`, after it, with the cursor in the copy.
 *
 * @param at - The position of the block; the cursor's block when not given.
 */
export function duplicateBlock(at?: number): Command {
  return (state, dispatch) => {
    const block = resolveBlock(state, at);
    if (!block) {
      return false;
    }
    if (dispatch) {
      const after = block.pos + block.node.nodeSize;
      const tr = state.tr.insert(after, block.node);
      tr.setSelection(Selection.near(tr.doc.resolve(after + 1)));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/**
 * Deletes the block the cursor is in, or the one at `at`. A list left with no item goes with it, and
 * a note or a box left with no block keeps an empty line.
 *
 * @param at - The position of the block; the cursor's block when not given.
 */
export function deleteBlock(at?: number): Command {
  return (state, dispatch) => {
    const block = resolveBlock(state, at);
    if (!block) {
      return false;
    }
    if (dispatch) {
      const $block = state.doc.resolve(block.pos);
      let from = block.pos;
      let to = block.pos + block.node.nodeSize;
      let depth = $block.depth;
      while (depth > 0 && LISTS.has($block.node(depth).type.name) && $block.node(depth).childCount === 1) {
        from = $block.before(depth);
        to = $block.after(depth);
        depth -= 1;
      }
      const tr = state.tr;
      if ($block.node(depth).childCount === 1) {
        tr.replaceWith(from, to, state.schema.nodes.paragraph!.create());
      } else {
        tr.delete(from, to);
      }
      tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size))));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/** Where the cursor goes in a block just added: in its first text, on the block itself, or on the line after it. */
type Focus = "text" | "node" | "inline-node" | "after";

function createBlock(schema: Schema, kind: BlockKind): { nodes: Node[]; focus: Focus } {
  const { nodes } = schema;
  const paragraph = () => nodes.paragraph!.create();
  const item = (attrs: Record<string, unknown> | null = null) => nodes.list_item!.create(attrs, paragraph());
  switch (kind) {
    case "text":
      return { nodes: [paragraph()], focus: "text" };
    case "heading1":
    case "heading2":
    case "heading3":
      return { nodes: [nodes.heading!.create({ level: HEADING_LEVELS[kind] })], focus: "text" };
    case "bulletList":
      return { nodes: [nodes.bullet_list!.create({ marker: BULLET }, item())], focus: "text" };
    case "orderedList":
      return {
        nodes: [nodes.ordered_list!.create(null, item({ listType: "ordered", label: "1." }))],
        focus: "text",
      };
    case "taskList":
      return { nodes: [nodes.bullet_list!.create({ marker: BULLET }, item({ checked: false }))], focus: "text" };
    case "quote":
      return { nodes: [nodes.blockquote!.create(null, paragraph())], focus: "text" };
    case "callout":
      return { nodes: [nodes.callout!.create({ marker: "NOTE" }, paragraph())], focus: "text" };
    case "toggle":
      return {
        nodes: [nodes.details!.create(null, [nodes.details_summary!.create(), paragraph()])],
        focus: "text",
      };
    case "codeBlock":
      return { nodes: [nodes.code_block!.create()], focus: "text" };
    case "mathBlock":
      return { nodes: [nodes.math_block!.create()], focus: "node" };
    case "table":
      return { nodes: [createTable(schema)], focus: "text" };
    case "image":
      return {
        nodes: [nodes.paragraph!.create(null, nodes.image!.create({ src: "", alt: "" }))],
        focus: "inline-node",
      };
    case "divider":
      return { nodes: [nodes.hr!.create(), paragraph()], focus: "after" };
  }
}

/** A table of three columns, a header, and two rows, as the insert menu adds one. */
function createTable(schema: Schema): Node {
  const { nodes } = schema;
  const cells = (type: "table_header" | "table_cell") =>
    Array.from({ length: 3 }, () => nodes[type]!.create(null, nodes.paragraph!.create()));
  return nodes.table!.create(null, [
    nodes.table_header_row!.create(null, cells("table_header")),
    nodes.table_row!.create(null, cells("table_cell")),
    nodes.table_row!.create(null, cells("table_cell")),
  ]);
}

/**
 * Adds a block: in place of the block at `at`, or the cursor's, when that is an empty line, and
 * otherwise after it, or after the nearest block that holds it where the new block can't go, as a
 * heading can't go in a list. The cursor goes in the new block.
 *
 * @param kind - The block to add.
 * @param at - The position of the block to add it at; the cursor's block when not given.
 */
export function insertBlock(kind: BlockKind, at?: number): Command {
  return (state, dispatch) => {
    const block = resolveBlock(state, at);
    if (!block) {
      return false;
    }
    const { nodes, focus } = createBlock(state.schema, kind);
    const fragment = Fragment.fromArray(nodes);
    const $block = state.doc.resolve(block.pos);
    const isEmptyLine = block.node.type.name === "paragraph" && block.node.content.size === 0;
    let insertAt: number | null = null;
    if (isEmptyLine && $block.parent.canReplace($block.index(), $block.index() + 1, fragment)) {
      insertAt = block.pos;
    } else {
      for (let depth = $block.depth; depth >= 0; depth -= 1) {
        const index = $block.index(depth) + 1;
        if ($block.node(depth).canReplace(index, index, fragment)) {
          insertAt = depth === $block.depth ? block.pos + block.node.nodeSize : $block.after(depth + 1);
          break;
        }
      }
    }
    if (insertAt === null) {
      return false;
    }
    if (dispatch) {
      const tr =
        insertAt === block.pos
          ? state.tr.replaceWith(block.pos, block.pos + block.node.nodeSize, fragment)
          : state.tr.insert(insertAt, fragment);
      tr.setSelection(selectionIn(tr, insertAt, nodes, focus));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function selectionIn(tr: Transaction, insertAt: number, nodes: readonly Node[], focus: Focus): Selection {
  switch (focus) {
    case "node":
      return NodeSelection.create(tr.doc, insertAt);
    case "inline-node":
      return NodeSelection.create(tr.doc, insertAt + 1);
    case "after":
      return TextSelection.create(tr.doc, insertAt + nodes[0]!.nodeSize + 1);
    case "text":
      return Selection.findFrom(tr.doc.resolve(insertAt), 1, true) ?? Selection.near(tr.doc.resolve(insertAt));
  }
}

/** Runs a command on a state, returning the change it makes, or null when it doesn't apply. */
function attempt(state: EditorState, command: Command): Transaction | null {
  let made: Transaction | null = null;
  return command(state, (tr) => (made = tr)) ? made : null;
}

/**
 * Runs changes one after another as one change, so one Undo takes them all back. Each step sees the
 * state the steps before it left, and returns the change it makes, or null to stop.
 */
function chain(steps: readonly ((state: EditorState) => Transaction | null)[]): Command {
  return (state, dispatch) => {
    const out = state.tr;
    let current = state;
    for (const step of steps) {
      const tr = step(current);
      if (!tr) {
        return false;
      }
      for (const part of tr.steps) {
        out.step(part);
      }
      current = current.apply(tr);
    }
    if (dispatch) {
      out.setSelection(Selection.fromJSON(out.doc, current.selection.toJSON()));
      dispatch(out.scrollIntoView());
    }
    return true;
  };
}

/** A step that puts the cursor in the block's first text, unless it is already in the block. */
function enter(block: Block): (state: EditorState) => Transaction | null {
  return (state) => {
    const { selection } = state;
    if (selection.from > block.pos && selection.to < block.pos + block.node.nodeSize) {
      return state.tr;
    }
    const inside = Selection.findFrom(state.doc.resolve(block.pos + 1), 1, true);
    return inside ? state.tr.setSelection(inside) : null;
  };
}

/** The step that makes the text block the cursor is in a block of `kind`. */
function makeTextBlock(kind: TextBlockKind): (state: EditorState) => Transaction | null {
  return (state) => {
    const { nodes } = state.schema;
    switch (kind) {
      case "text":
        return attempt(state, setBlockType(nodes.paragraph!));
      case "heading1":
      case "heading2":
      case "heading3":
        return attempt(state, setBlockType(nodes.heading!, { level: HEADING_LEVELS[kind] }));
      case "codeBlock":
        return attempt(state, setBlockType(nodes.code_block!));
      case "quote":
        return attempt(state, wrapIn(nodes.blockquote!));
      case "bulletList":
        return attempt(state, wrapInList(nodes.bullet_list!));
      case "orderedList":
        return attempt(state, wrapInList(nodes.ordered_list!));
      case "taskList": {
        const wrapped = attempt(state, wrapInList(nodes.bullet_list!));
        return wrapped && markTask(state.apply(wrapped), wrapped);
      }
    }
  };
}

/** Adds to `tr` the change that makes the list item the cursor is in, in `state`, a task. */
function markTask(state: EditorState, tr: Transaction): Transaction | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "list_item") {
      return tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, checked: false });
    }
  }
  return null;
}

/** Changes a list item's list to `listType`, and whether the item is a task. */
function relist(block: Block, kind: "bulletList" | "orderedList" | "taskList"): Command {
  return (state, dispatch) => {
    const $block = state.doc.resolve(block.pos);
    const list = $block.parent;
    const listType = kind === "orderedList" ? state.schema.nodes.ordered_list! : list.type;
    const listTypeName = kind === "taskList" ? list.type.name : kind === "orderedList" ? "ordered" : "bullet";
    const checked = kind === "taskList" ? (block.node.attrs.checked ?? false) : null;
    const targetList = kind === "bulletList" ? state.schema.nodes.bullet_list! : listType;
    if (targetList === list.type && checked === block.node.attrs.checked) {
      return false;
    }
    if (dispatch) {
      const tr = state.tr;
      if (targetList !== list.type) {
        tr.setNodeMarkup($block.before(), targetList);
        list.forEach((item, offset) => {
          tr.setNodeMarkup($block.start() + offset, undefined, { ...item.attrs, listType: listTypeName });
        });
      }
      const item = tr.doc.nodeAt(block.pos)!;
      tr.setNodeMarkup(block.pos, undefined, { ...item.attrs, checked });
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/**
 * Turns the block the cursor is in, or the one at `at`, into a block of `kind`, keeping its text. A
 * list item turned into text or a heading leaves its list, and a quote or callout turned into
 * another block leaves its box.
 *
 * @param kind - The block to turn it into.
 * @param at - The position of the block; the cursor's block when not given.
 * @returns A command that doesn't apply to a block that holds no text of its own, such as a table.
 */
export function turnInto(kind: TextBlockKind, at?: number): Command {
  return (state, dispatch, view) => {
    const block = resolveBlock(state, at);
    if (!block) {
      return false;
    }
    const { nodes } = state.schema;
    switch (block.node.type.name) {
      case "paragraph":
      case "heading":
      case "code_block":
        return chain([enter(block), makeTextBlock(kind)])(state, dispatch, view);
      case "list_item": {
        if (kind === "bulletList" || kind === "orderedList" || kind === "taskList") {
          return relist(block, kind)(state, dispatch, view);
        }
        const leave = (current: EditorState) => attempt(current, liftListItem(nodes.list_item!));
        const steps = kind === "text" ? [enter(block), leave] : [enter(block), leave, makeTextBlock(kind)];
        return chain(steps)(state, dispatch, view);
      }
      case "blockquote":
      case "callout": {
        if (kind === "quote" && block.node.type.name === "blockquote") {
          return false;
        }
        const leave = (current: EditorState) => attempt(current, lift);
        const steps = kind === "text" ? [enter(block), leave] : [enter(block), leave, makeTextBlock(kind)];
        return chain(steps)(state, dispatch, view);
      }
      default:
        return false;
    }
  };
}
