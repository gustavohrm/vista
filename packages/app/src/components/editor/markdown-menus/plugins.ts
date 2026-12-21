import { keymap } from "@milkdown/prose/keymap";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@milkdown/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/prose/view";
import { $prose } from "@milkdown/utils";

import { t } from "../../../i18n";
import type { MilkdownPlugin } from "../markdown-blocks/milkdown-plugin";
import { FORMAT_LABELS, INSERT_ACTIONS, runFormatAction, type FormatUi, type InsertActionId } from "./actions";
import { moveBlock } from "./blocks";

/** The insert menu opened by typing `/`: where the `/` is, the text typed after it, and the highlighted item. */
export interface SlashMenuState {
  from: number;
  query: string;
  index: number;
}

export const slashKey = new PluginKey<SlashMenuState | null>("vista-slash");

/**
 * The insert menu's items whose name holds the text typed after `/`, in the menu's order.
 *
 * @param query - The text typed after `/`.
 */
export function slashItems(query: string): InsertActionId[] {
  const needle = query.trim().toLocaleLowerCase();
  return needle === ""
    ? [...INSERT_ACTIONS]
    : INSERT_ACTIONS.filter((id) => t(FORMAT_LABELS[id]).toLocaleLowerCase().includes(needle));
}

/** The slash menu's state after a change, or null when the change closes it. */
function followSlash(value: SlashMenuState, state: EditorState, mappedFrom: number): SlashMenuState | null {
  const { selection, doc } = state;
  if (!selection.empty || mappedFrom >= selection.head || doc.textBetween(mappedFrom, mappedFrom + 1) !== "/") {
    return null;
  }
  if (selection.$head.start() !== doc.resolve(mappedFrom).start()) {
    return null;
  }
  const query = doc.textBetween(mappedFrom + 1, selection.head);
  // A space with nothing matched means the `/` was text, as in "either/or ".
  if (/\s$/.test(query) && slashItems(query).length === 0) {
    return null;
  }
  return { from: mappedFrom, query, index: query === value.query ? value.index : 0 };
}

/**
 * Chooses an item of the slash menu: removes the `/` and the text typed after it, then runs the item.
 *
 * @param view - The editor.
 * @param id - The item chosen.
 * @param ui - The editor interface the link and image items open.
 */
export function chooseSlashItem(view: EditorView, id: InsertActionId, ui: FormatUi): void {
  const slash = slashKey.getState(view.state);
  if (!slash) {
    return;
  }
  view.dispatch(view.state.tr.delete(slash.from, view.state.selection.head).setMeta(slashKey, null));
  runFormatAction(view, id, { source: "menu", ui });
}

/** Closes the slash menu, leaving what was typed as text. */
export function closeSlashMenu(view: EditorView): void {
  if (slashKey.getState(view.state)) {
    view.dispatch(view.state.tr.setMeta(slashKey, null));
  }
}

function isSlashAllowed(state: EditorState, from: number): boolean {
  const $from = state.doc.resolve(from);
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) {
    return false;
  }
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, " ");
  return before === "" || /\s$/.test(before);
}

const URL_PATTERN = /^(https?:\/\/|mailto:)\S+$/i;

/** What the menus' plugins tell the editor's interface. */
export interface MenuPluginOptions {
  /** Called after every change to the editor's state, and when it gains or loses focus, so its interface can follow it. */
  onUpdate: (view: EditorView) => void;
  /** The editor interface the link and image actions open. */
  ui: FormatUi;
  /** The id of the list the slash menu shows, which the editor names as the list it controls. */
  slashMenuId: string;
}

/**
 * A block being dragged by its handle: the blocks it moves among, each marked with its index as
 * its key, and how far each is moved from its place, as `useReorderDrag` reports it.
 */
export interface BlockDragState {
  /** The position of each block it moves among, in order. */
  positions: number[];
  /** Each moved block's offset, in pixels, by key. */
  offsets: Readonly<Record<string, number>>;
  /** The key of the block being dragged. */
  dragged: string;
  /** Whether the blocks are sliding into their final places. */
  isSettling: boolean;
  /** Whether the blocks move without sliding. */
  isReducedMotion: boolean;
}

/** The attribute that marks each block a drag moves among, holding its key. */
export const BLOCK_SLOT_ATTRIBUTE = "data-block-slot";

export const blockDragKey = new PluginKey<BlockDragState | null>("vista-block-drag");

function dragDecorations(state: EditorState): DecorationSet {
  const drag = blockDragKey.getState(state);
  if (!drag) {
    return DecorationSet.empty;
  }
  const decorations = drag.positions.flatMap((pos, index) => {
    const node = state.doc.nodeAt(pos);
    if (!node) {
      return [];
    }
    const key = String(index);
    const offset = drag.offsets[key] ?? 0;
    const isDragged = key === drag.dragged;
    const slides = !drag.isReducedMotion && (!isDragged || drag.isSettling);
    const attrs: Record<string, string> = { [BLOCK_SLOT_ATTRIBUTE]: key };
    const classes = [isDragged ? "markdown-block-dragged" : "", slides ? "markdown-block-sliding" : ""].filter(Boolean);
    if (classes.length > 0) {
      attrs.class = classes.join(" ");
    }
    if (offset !== 0) {
      attrs.style = `transform: translateY(${offset}px)`;
    }
    return [Decoration.node(pos, pos + node.nodeSize, attrs)];
  });
  return DecorationSet.create(state.doc, decorations);
}

/**
 * The rich view's menu behaviour that lives in the editor: the slash menu's state and keys, the
 * keys the Format commands name that the presets don't bind (`Ctrl+K`, `Alt+Shift+Up` and
 * `Alt+Shift+Down`), and linking selected text to a pasted URL.
 *
 * @param options - Where the editor's interface listens.
 */
export function menuPlugins(options: MenuPluginOptions): MilkdownPlugin[] {
  const { onUpdate, ui, slashMenuId } = options;

  const slash = $prose(
    () =>
      new Plugin<SlashMenuState | null>({
        key: slashKey,
        state: {
          init: () => null,
          apply: (tr, value, _old, state) => {
            const meta = tr.getMeta(slashKey) as SlashMenuState | null | undefined;
            if (meta !== undefined) {
              return meta;
            }
            return value && followSlash(value, state, tr.mapping.map(value.from));
          },
        },
        props: {
          handleTextInput: (view, from, to, text) => {
            if (text !== "/" || from !== to || !isSlashAllowed(view.state, from)) {
              return false;
            }
            view.dispatch(view.state.tr.insertText(text, from, to).setMeta(slashKey, { from, query: "", index: 0 }));
            return true;
          },
          handleKeyDown: (view, event) => {
            const value = slashKey.getState(view.state);
            if (!value) {
              return false;
            }
            const items = slashItems(value.query);
            const move = (index: number) =>
              view.dispatch(
                view.state.tr.setMeta(slashKey, { ...value, index: (index + items.length) % items.length }),
              );
            switch (event.key) {
              case "ArrowDown":
              case "ArrowUp":
                if (items.length > 0) {
                  move(value.index + (event.key === "ArrowDown" ? 1 : -1));
                  return true;
                }
                return false;
              case "Enter":
              case "Tab": {
                const chosen = items[value.index];
                if (!chosen) {
                  closeSlashMenu(view);
                  return false;
                }
                chooseSlashItem(view, chosen, ui);
                return true;
              }
              case "Escape":
                closeSlashMenu(view);
                return true;
              default:
                return false;
            }
          },
          attributes: (state): Record<string, string> => {
            const value = slashKey.getState(state);
            return value && slashItems(value.query).length > 0
              ? { "aria-controls": slashMenuId, "aria-activedescendant": `${slashMenuId}-${value.index}` }
              : {};
          },
        },
      }),
  );

  const keys = $prose(() =>
    keymap({
      "Mod-k": () => {
        ui.editLink();
        return true;
      },
      "Alt-Shift-ArrowUp": moveBlock(-1),
      "Alt-Shift-ArrowDown": moveBlock(1),
    }),
  );

  const pasteLink = $prose(
    () =>
      new Plugin({
        props: {
          handlePaste: (view, event) => {
            const text = event.clipboardData?.getData("text/plain").trim() ?? "";
            const { selection, schema } = view.state;
            const link = schema.marks.link;
            if (!link || selection.empty || !(selection instanceof TextSelection) || !URL_PATTERN.test(text)) {
              return false;
            }
            if (!selection.$from.sameParent(selection.$to)) {
              return false;
            }
            view.dispatch(view.state.tr.addMark(selection.from, selection.to, link.create({ href: text })));
            return true;
          },
        },
      }),
  );

  const drag = $prose(
    () =>
      new Plugin<BlockDragState | null>({
        key: blockDragKey,
        state: {
          init: () => null,
          apply: (tr, value) => {
            const meta = tr.getMeta(blockDragKey) as BlockDragState | null | undefined;
            if (meta !== undefined) {
              return meta;
            }
            return value && tr.docChanged
              ? { ...value, positions: value.positions.map((pos) => tr.mapping.map(pos, 1)) }
              : value;
          },
        },
        props: { decorations: dragDecorations },
      }),
  );

  const bridge = $prose(
    () =>
      new Plugin({
        view: (view) => {
          onUpdate(view);
          return { update: (updated) => onUpdate(updated) };
        },
        props: {
          handleDOMEvents: {
            focus: (view) => {
              onUpdate(view);
              return false;
            },
            blur: (view) => {
              onUpdate(view);
              return false;
            },
          },
        },
      }),
  );

  return [slash, keys, pasteLink, drag, bridge];
}
