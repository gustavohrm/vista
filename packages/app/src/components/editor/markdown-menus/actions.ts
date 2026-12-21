import { toggleMark } from "@milkdown/prose/commands";
import { NodeSelection, Selection, TextSelection, type Command } from "@milkdown/prose/state";
import type { EditorView } from "@milkdown/prose/view";

import type { t } from "../../../i18n";
import { insertFootnote } from "../markdown-blocks";
import {
  deleteBlock,
  duplicateBlock,
  insertBlock,
  moveBlock,
  TEXT_BLOCK_KINDS,
  turnInto,
  type BlockKind,
  type TextBlockKind,
} from "./blocks";

type TranslationKey = Parameters<typeof t>[0];

/** What the insert menu adds. */
export type InsertActionId = BlockKind | "footnote";
/** What the block menu does to a block, besides turning it into another. */
export type BlockActionId = "duplicate" | "moveUp" | "moveDown" | "delete";
/** What the format bar does to a selection. */
export type MarkActionId = "bold" | "italic" | "strikethrough" | "inlineCode" | "inlineMath" | "link";
/** Every item of the insert menu, the block menu, and the format bar: each is a command in the Format category. */
export type FormatActionId = InsertActionId | BlockActionId | MarkActionId;

/** The insert menu's items, in its order. */
export const INSERT_ACTIONS: readonly InsertActionId[] = [
  "text",
  "heading1",
  "heading2",
  "heading3",
  "bulletList",
  "orderedList",
  "taskList",
  "quote",
  "callout",
  "toggle",
  "codeBlock",
  "mathBlock",
  "table",
  "image",
  "divider",
  "footnote",
];

/** The block menu's items after **Turn into**, in its order. */
export const BLOCK_ACTIONS: readonly BlockActionId[] = ["duplicate", "moveUp", "moveDown", "delete"];

/** The format bar's buttons, in its order. */
export const MARK_ACTIONS: readonly MarkActionId[] = [
  "bold",
  "italic",
  "strikethrough",
  "inlineCode",
  "inlineMath",
  "link",
];

/** Every Format command, in the order the palette lists them. */
export const FORMAT_ACTIONS: readonly FormatActionId[] = [...INSERT_ACTIONS, ...BLOCK_ACTIONS, ...MARK_ACTIONS];

/** Each action's name, as its command, its menu item, and its button show it. */
export const FORMAT_LABELS: Readonly<Record<FormatActionId, TranslationKey>> = {
  text: "commands.format.text",
  heading1: "commands.format.heading1",
  heading2: "commands.format.heading2",
  heading3: "commands.format.heading3",
  bulletList: "commands.format.bulletList",
  orderedList: "commands.format.orderedList",
  taskList: "commands.format.taskList",
  quote: "commands.format.quote",
  callout: "commands.format.callout",
  toggle: "commands.format.toggle",
  codeBlock: "commands.format.codeBlock",
  mathBlock: "commands.format.mathBlock",
  table: "commands.format.table",
  image: "commands.format.image",
  divider: "commands.format.divider",
  footnote: "commands.format.footnote",
  duplicate: "commands.format.duplicate",
  moveUp: "commands.format.moveUp",
  moveDown: "commands.format.moveDown",
  delete: "commands.format.delete",
  bold: "commands.format.bold",
  italic: "commands.format.italic",
  strikethrough: "commands.format.strikethrough",
  inlineCode: "commands.format.inlineCode",
  inlineMath: "commands.format.inlineMath",
  link: "commands.format.link",
};

/**
 * The keys the rich view handles for an action, shown as hints. The editor's keymaps bind them, so
 * the app doesn't, and they aren't customizable, as for Undo.
 */
export const FORMAT_KEYS: Readonly<Partial<Record<FormatActionId, string>>> = {
  text: "Mod+Alt+0",
  heading1: "Mod+Alt+1",
  heading2: "Mod+Alt+2",
  heading3: "Mod+Alt+3",
  orderedList: "Mod+Alt+7",
  bulletList: "Mod+Alt+8",
  codeBlock: "Mod+Alt+C",
  quote: "Mod+Shift+B",
  moveUp: "Alt+Shift+Up",
  moveDown: "Alt+Shift+Down",
  bold: "Mod+B",
  italic: "Mod+I",
  inlineCode: "Mod+E",
  strikethrough: "Mod+Alt+X",
  link: "Mod+K",
};

/** What typed at the start of a line makes the block, shown in the insert menu where there is one. */
export const MARKDOWN_SHORTCUTS: Readonly<Partial<Record<InsertActionId, string>>> = {
  heading1: "#",
  heading2: "##",
  heading3: "###",
  bulletList: "-",
  orderedList: "1.",
  taskList: "[ ]",
  quote: ">",
  codeBlock: "```",
  table: "|3x3|",
  divider: "---",
};

/** What an action needs from the editor's own interface, which commands can't show. */
export interface FormatUi {
  /** Shows the link's fields, for the selection or the link the cursor is in. */
  editLink: () => void;
  /** Asks for the path of the image just added, which is selected. */
  editImagePath: () => void;
}

/** Where an action was chosen, which decides what a text block does: a menu adds one, a key or the palette turns the cursor's block into it. */
export type FormatSource = "menu" | "command";

const TURN_INTO = new Set<string>(TEXT_BLOCK_KINDS);

function markCommand(view: EditorView, name: string): Command {
  const mark = view.state.schema.marks[name];
  return mark ? toggleMark(mark) : () => false;
}

/** Puts the selected text in inline math, or adds empty inline math to type in when nothing is selected. */
const insertInlineMath: Command = (state, dispatch) => {
  const type = state.schema.nodes.math_inline;
  const { from, to, $from } = state.selection;
  if (!type || !$from.parent.inlineContent || !$from.parent.type.contentMatch.matchType(type)) {
    return false;
  }
  if (dispatch) {
    const tr = state.tr.replaceWith(from, to, type.create({ value: state.doc.textBetween(from, to, " ") }));
    dispatch(tr.setSelection(NodeSelection.create(tr.doc, from)).scrollIntoView());
  }
  return true;
};

function commandFor(view: EditorView, id: FormatActionId, source: FormatSource, at?: number): Command {
  switch (id) {
    case "footnote":
      return insertFootnote;
    case "duplicate":
      return duplicateBlock(at);
    case "moveUp":
      return moveBlock(-1, at);
    case "moveDown":
      return moveBlock(1, at);
    case "delete":
      return deleteBlock(at);
    case "bold":
      return markCommand(view, "strong");
    case "italic":
      return markCommand(view, "emphasis");
    case "strikethrough":
      return markCommand(view, "strike_through");
    case "inlineCode":
      return markCommand(view, "inlineCode");
    case "inlineMath":
      return insertInlineMath;
    case "link":
      return (state) => state.selection instanceof TextSelection;
    default:
      return source === "command" && TURN_INTO.has(id) ? turnInto(id as TextBlockKind, at) : insertBlock(id, at);
  }
}

/**
 * Whether an action can run where the cursor is, or on the block at `at`, such as Move Up below the first block.
 *
 * @param view - The editor.
 * @param id - The action.
 * @param source - Where it would be chosen.
 * @param at - The block it would act on, as `blockAt` gives its position; the cursor's when not given.
 */
export function canRunFormatAction(view: EditorView, id: FormatActionId, source: FormatSource, at?: number): boolean {
  return commandFor(view, id, source, at)(view.state);
}

/**
 * Runs an action where the cursor is, or on the block at `at`, then returns focus to the editor.
 * A footnote chosen for a block goes at the end of its text.
 *
 * @param view - The editor.
 * @param id - The action.
 * @param options - Where it was chosen, the block it acts on, and the editor interface the link and image actions open.
 * @returns Whether it ran.
 */
export function runFormatAction(
  view: EditorView,
  id: FormatActionId,
  options: { source: FormatSource; ui: FormatUi; at?: number },
): boolean {
  const { source, ui, at } = options;
  if (id === "link") {
    ui.editLink();
    return true;
  }
  if (id === "footnote" && at !== undefined) {
    const node = view.state.doc.nodeAt(at);
    if (node) {
      const end = Selection.near(view.state.doc.resolve(at + node.nodeSize), -1);
      view.dispatch(view.state.tr.setSelection(end));
    }
  }
  const hasRun = commandFor(view, id, source, id === "footnote" ? undefined : at)(view.state, view.dispatch, view);
  if (!hasRun) {
    return false;
  }
  view.focus();
  const { selection } = view.state;
  if (selection instanceof NodeSelection && selection.node.type.name.startsWith("math_")) {
    // The math view shows its field when pressed, which is the one way it offers to start editing.
    view.nodeDOM(selection.from)?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  } else if (id === "image") {
    ui.editImagePath();
  }
  return true;
}
