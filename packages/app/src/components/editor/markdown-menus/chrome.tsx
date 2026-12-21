import type { MarkType } from "@milkdown/prose/model";
import { NodeSelection, TextSelection, type EditorState } from "@milkdown/prose/state";
import type { EditorView } from "@milkdown/prose/view";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { headingSlugs, resolveLinkTarget } from "../../../domain/link-target";
import { t } from "../../../i18n";
import { useReducedMotion } from "../../../theme/appearance";
import { Tooltip } from "../../feedback/tooltip";
import { Menu, MENU_SEPARATOR, toAriaShortcut, type MenuEntry } from "../../menu/menu";
import { useReorderDrag } from "../../use-reorder-drag";
import {
  BLOCK_ACTIONS,
  canRunFormatAction,
  FORMAT_KEYS,
  FORMAT_LABELS,
  INSERT_ACTIONS,
  MARK_ACTIONS,
  MARKDOWN_SHORTCUTS,
  runFormatAction,
  type FormatUi,
  type MarkActionId,
} from "./actions";
import { blockAt, blockKind, moveBlockTo, TEXT_BLOCK_KINDS, turnInto, type Block } from "./blocks";
import { FORMAT_ICONS } from "./icons";
import { linkAt, removeLink, writeLink, type LinkRange } from "./links";
import { BLOCK_SLOT_ATTRIBUTE, blockDragKey, chooseSlashItem, slashItems, slashKey } from "./plugins";
import { TableControls } from "./table-controls";

/** The editor's view as its interface follows it: set once it exists, and announced after every change. */
export interface ViewStore {
  readonly view: EditorView | null;
  /** Records the view after a change, telling the interface. */
  set: (view: EditorView) => void;
  /** Forgets the view, as the editor goes. */
  clear: () => void;
  subscribe: (listener: () => void) => () => void;
  /** A number that changes with every announcement, so the interface knows to draw again. */
  version: () => number;
}

/** Makes an empty {@link ViewStore}. */
export function createViewStore(): ViewStore {
  let view: EditorView | null = null;
  let version = 0;
  const listeners = new Set<() => void>();
  const announce = () => {
    version += 1;
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    get view() {
      return view;
    },
    set: (next) => {
      view = next;
      announce();
    },
    clear: () => {
      view = null;
      announce();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
  };
}

function useView(store: ViewStore): EditorView | null {
  useSyncExternalStore(store.subscribe, store.version);
  return store.view;
}

/** The editor interface that commands open, connected to the interface on screen once it mounts. */
export interface ChromeController extends FormatUi {
  connect: (handlers: FormatUi | null) => void;
}

/** Makes a {@link ChromeController} that does nothing until the interface connects. */
export function createChromeController(): ChromeController {
  let handlers: FormatUi | null = null;
  return {
    connect: (next) => {
      handlers = next;
    },
    editLink: () => handlers?.editLink(),
    editImagePath: () => handlers?.editImagePath(),
  };
}

/** The headings of a note, with the anchor a `#fragment` names each by. */
function headingsOf(state: EditorState): { pos: number; level: number; text: string; slug: string }[] {
  const found: { pos: number; level: number; text: string }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      found.push({ pos, level: Number(node.attrs.level), text: node.textContent });
      return false;
    }
    return true;
  });
  const slugs = headingSlugs(found.map((heading) => heading.text));
  return found.map((heading, index) => ({ ...heading, slug: slugs[index] ?? "" }));
}

/**
 * Scrolls a note to the heading a `#fragment` names.
 *
 * @param view - The editor.
 * @param fragment - The anchor, without its `#`.
 * @returns Whether the note has that heading.
 */
export function scrollToHeading(view: EditorView, fragment: string): boolean {
  const wanted = fragment.toLowerCase();
  const heading = headingsOf(view.state).find((each) => each.slug === wanted);
  const dom = heading && view.nodeDOM(heading.pos);
  if (!(dom instanceof Element)) {
    return false;
  }
  dom.scrollIntoView({ block: "start" });
  return true;
}

/** The menu the + or the handle opened, for the block at `at`. */
interface OpenMenu {
  type: "insert" | "block" | "turnInto";
  at: number;
  x: number;
  y: number;
  returnTo: HTMLElement;
}

/** The link's two fields: the range they rewrite, and what they show. */
interface LinkFields extends LinkRange {
  wasLink: boolean;
}

/** The width of the + and the handle together, in pixels, which sit left of the block. */
const CONTROLS_WIDTH_PX = 48;
/** How far a list item's marker sits left of its text, in pixels, which the controls stay clear of. */
const LIST_MARKER_PX = 20;
/** The height of the controls' row, in pixels, centred on the block's first line. */
const CONTROLS_HEIGHT_PX = 24;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A box in the window, as a box in the column's coordinates. */
function toLocal(column: HTMLElement, box: Box): Box {
  const origin = column.getBoundingClientRect();
  return {
    left: box.left - origin.left,
    top: box.top - origin.top,
    right: box.right - origin.left,
    bottom: box.bottom - origin.top,
  };
}

function coordsAt(view: EditorView, pos: number): Box | null {
  try {
    return view.coordsAtPos(pos);
  } catch {
    return null;
  }
}

/** Finds the block whose element is `dom`. */
function blockOfDom(view: EditorView, dom: Element): Block | null {
  let found: Block | null = null;
  view.state.doc.descendants((node, pos) => {
    if (found) {
      return false;
    }
    if (view.nodeDOM(pos) === dom) {
      found = { pos, node };
      return false;
    }
    return true;
  });
  return found;
}

function blockAtElement(view: EditorView, target: Node): Element | null {
  let pos: number;
  try {
    pos = view.posAtDOM(target, 0);
  } catch {
    return null;
  }
  const block = blockAt(view.state, pos);
  const dom = block && view.nodeDOM(block.pos);
  return dom instanceof Element ? dom : null;
}

function isWholeRangeMarked(state: EditorState, type: MarkType | undefined): boolean {
  const { from, to } = state.selection;
  if (!type) {
    return false;
  }
  let hasText = false;
  let isMarked = true;
  state.doc.nodesBetween(from, to, (node) => {
    if (node.isText) {
      hasText = true;
      isMarked &&= type.isInSet(node.marks) !== undefined;
    }
  });
  return hasText && isMarked;
}

const MARK_TYPES: Partial<Record<MarkActionId, string>> = {
  bold: "strong",
  italic: "emphasis",
  strikethrough: "strike_through",
  inlineCode: "inlineCode",
  link: "link",
};

/** Whether the selection is text a link can cover: in one paragraph or heading that takes links. */
function canLinkSelection(state: EditorState): boolean {
  const { selection, schema } = state;
  const link = schema.marks.link;
  return (
    link !== undefined &&
    selection instanceof TextSelection &&
    selection.$from.sameParent(selection.$to) &&
    selection.$from.parent.inlineContent &&
    selection.$from.parent.type.allowsMarkType(link)
  );
}

function isPointerCoarse(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

interface MarkdownChromeProps {
  store: ViewStore;
  controller: ChromeController;
  /** The id the slash menu's list takes, which the editor names. */
  slashMenuId: string;
  /** The note's scrolling container, which a dragged block scrolls near its edge. */
  scrollRef: RefObject<HTMLElement | null>;
  /** The note's column, which the interface is laid out over. */
  columnRef: RefObject<HTMLElement | null>;
  /** The note's workspace-relative path, which a relative link resolves from. */
  documentPath?: string;
  /** Opens a web address or a file in the workspace. Without it, only links to this note's headings open. */
  onOpenLink?: (href: string) => void;
}

/**
 * The rich view's interface over the note: the + and the handle beside a block, the menus they
 * open, a table's handles, the slash menu, the format bar over a selection, a link's popover and fields, and an
 * image's popover.
 *
 * @param props - The editor it follows, and where it is laid out.
 * @returns The interface, laid over the note's column.
 */
export function MarkdownChrome({
  store,
  controller,
  slashMenuId,
  scrollRef,
  columnRef,
  documentPath,
  onOpenLink,
}: MarkdownChromeProps) {
  const view = useView(store);
  const [hovered, setHovered] = useState<Element | null>(null);
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [dismissedBar, setDismissedBar] = useState<string | null>(null);
  const [dismissedLink, setDismissedLink] = useState<number | null>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [linkFields, setLinkFields] = useState<LinkFields | null>(null);
  // An image just added from the insert menu, whose popover opens with its path to type.
  const [newImageAt, setNewImageAt] = useState<number | null>(null);
  const [dismissedImage, setDismissedImage] = useState<number | null>(null);
  const [focusedPart, setFocusedPart] = useState<"bar" | "popover" | "image" | null>(null);
  const isReducedMotion = useReducedMotion();

  const openHref = (href: string) => {
    const target = resolveLinkTarget(href, documentPath ?? "");
    if (target.kind === "heading") {
      if (store.view) {
        scrollToHeading(store.view, target.fragment);
      }
    } else if (target.kind !== "none") {
      onOpenLink?.(href);
    }
  };
  const canOpen = (href: string) => {
    const kind = resolveLinkTarget(href, documentPath ?? "").kind;
    return kind === "heading" || (kind !== "none" && onOpenLink !== undefined);
  };
  const openHrefRef = useRef(openHref);
  openHrefRef.current = openHref;

  useEffect(() => {
    controller.connect({
      editLink: () => {
        const current = store.view;
        if (!current) {
          return;
        }
        const { state } = current;
        const { selection } = state;
        const link = linkAt(state, selection.from);
        if (link && selection.from >= link.from && selection.to <= link.to) {
          setLinkFields({ ...link, wasLink: true });
        } else if (canLinkSelection(state)) {
          const { from, to } = selection;
          setLinkFields({ from, to, href: "", text: state.doc.textBetween(from, to), wasLink: false });
        }
      },
      editImagePath: () => {
        const selection = store.view?.state.selection;
        if (selection instanceof NodeSelection && selection.node.type.name === "image") {
          setNewImageAt(selection.from);
        }
      },
    });
    return () => controller.connect(null);
  }, [controller, store]);

  // Follows the pointer over the note, and a press on it, which hides the format bar while the
  // selection is dragged and opens a link on Ctrl+click.
  useEffect(() => {
    const column = columnRef.current;
    if (!column) {
      return undefined;
    }
    const handleOver = (event: MouseEvent) => {
      const current = store.view;
      const target = event.target as Node;
      if (current && current.dom.contains(target) && target !== current.dom) {
        const dom = blockAtElement(current, target);
        if (dom) {
          setHovered(dom);
        }
      }
    };
    // Between blocks the pointer is over the editor itself, so the block is found by where it is.
    const handleMove = (event: MouseEvent) => {
      const current = store.view;
      if (!current || event.target !== current.dom) {
        return;
      }
      const rect = current.dom.getBoundingClientRect();
      const left = Math.min(Math.max(event.clientX, rect.left + 8), rect.right - 8);
      let found: ReturnType<EditorView["posAtCoords"]> = null;
      try {
        found = current.posAtCoords({ left, top: event.clientY });
      } catch {
        // A document with no layout, such as one not shown.
      }
      const block = found && blockAt(current.state, found.inside >= 0 ? found.inside : found.pos);
      const dom = block && current.nodeDOM(block.pos);
      if (dom instanceof Element) {
        setHovered(dom);
      }
    };
    const handleLeave = () => setHovered(null);
    const handleDown = (event: MouseEvent) => {
      const current = store.view;
      if (!current || !current.dom.contains(event.target as Node)) {
        return;
      }
      setIsPointerDown(true);
      setDismissedBar(null);
      const link = event.ctrlKey || event.metaKey ? linkUnder(current, event.target as Node) : null;
      setDismissedLink(link ? link.from : null);
    };
    const handleUp = () => setIsPointerDown(false);
    const handleClick = (event: MouseEvent) => {
      const current = store.view;
      if (!current || !(event.ctrlKey || event.metaKey) || !current.dom.contains(event.target as Node)) {
        return;
      }
      const link = linkUnder(current, event.target as Node);
      if (link) {
        event.preventDefault();
        setDismissedLink(link.from);
        openHrefRef.current(link.href);
      }
    };
    column.addEventListener("mouseover", handleOver);
    column.addEventListener("mousemove", handleMove);
    column.addEventListener("mouseleave", handleLeave);
    column.addEventListener("mousedown", handleDown);
    column.addEventListener("click", handleClick);
    window.addEventListener("mouseup", handleUp);
    return () => {
      column.removeEventListener("mouseover", handleOver);
      column.removeEventListener("mousemove", handleMove);
      column.removeEventListener("mouseleave", handleLeave);
      column.removeEventListener("mousedown", handleDown);
      column.removeEventListener("click", handleClick);
      window.removeEventListener("mouseup", handleUp);
    };
  }, [columnRef, store]);

  // Dragging a block by its handle.
  const suppressClickRef = useRef(false);
  const { drag, startDrag } = useReorderDrag(
    scrollRef,
    (key, toIndex) => {
      const current = store.view;
      const positions = current && blockDragKey.getState(current.state)?.positions;
      const at = positions?.[Number(key)];
      const to = positions?.[toIndex];
      if (!current || at === undefined || to === undefined) {
        return;
      }
      // The move clears the drag's marks in the same change, so the blocks never show their offsets in their new places.
      moveBlockTo(at, current.state.doc.resolve(to).index())(current.state, (tr) =>
        current.dispatch(tr.setMeta(blockDragKey, null)),
      );
      current.focus();
    },
    isReducedMotion,
    { axis: "y", itemAttribute: BLOCK_SLOT_ATTRIBUTE },
  );
  useEffect(() => {
    const current = store.view;
    const marked = current && blockDragKey.getState(current.state);
    if (!current || !marked) {
      return;
    }
    if (drag) {
      suppressClickRef.current = true;
      current.dispatch(
        current.state.tr.setMeta(blockDragKey, { ...marked, offsets: drag.offsets, isSettling: drag.isSettling }),
      );
    } else if (suppressClickRef.current) {
      current.dispatch(current.state.tr.setMeta(blockDragKey, null));
    }
  }, [drag, store]);

  // Escape hides the format bar or a link's popover, until the selection changes.
  const escapeRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    const dom = view?.dom;
    if (!dom) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && escapeRef.current()) {
        event.preventDefault();
      } else if (event.key !== "Escape") {
        setDismissedLink(null);
      }
    };
    dom.addEventListener("keydown", handleKeyDown);
    return () => dom.removeEventListener("keydown", handleKeyDown);
  }, [view]);

  const column = columnRef.current;
  if (!view || !column) {
    return null;
  }
  const { state } = view;
  const { selection } = state;
  const hasFocus = view.hasFocus();
  const slash = slashKey.getState(state);
  const slashOptions = slash ? slashItems(slash.query) : [];

  // The format bar.
  const barKey = `${selection.from}:${selection.to}`;
  const isBarShown =
    selection instanceof TextSelection &&
    !selection.empty &&
    !selection.$from.parent.type.spec.code &&
    (hasFocus || focusedPart === "bar") &&
    !isPointerDown &&
    dismissedBar !== barKey &&
    !linkFields &&
    !slash;

  // A link's popover.
  const link = selection.empty ? linkAt(state, selection.from) : null;
  const isPopoverShown =
    link !== null &&
    (hasFocus || focusedPart === "popover") &&
    !linkFields &&
    !slash &&
    !isPointerDown &&
    dismissedLink !== link.from;

  // An image's popover, for the image selected, as a click selects it.
  const selectedImage =
    selection instanceof NodeSelection && selection.node.type.name === "image" ? selection.from : null;
  const imageAt =
    newImageAt !== null && state.doc.nodeAt(newImageAt)?.type.name === "image"
      ? newImageAt
      : selectedImage !== null &&
          (hasFocus || focusedPart === "image") &&
          dismissedImage !== selectedImage &&
          !isPointerDown &&
          !slash
        ? selectedImage
        : null;
  const imageNode = imageAt === null ? null : state.doc.nodeAt(imageAt);
  if (dismissedImage !== null && dismissedImage !== selectedImage) {
    setDismissedImage(null);
  }

  escapeRef.current = () => {
    if (imageAt !== null) {
      setDismissedImage(imageAt);
      return true;
    }
    if (isBarShown) {
      setDismissedBar(barKey);
      return true;
    }
    if (isPopoverShown) {
      setDismissedLink(link.from);
      return true;
    }
    return false;
  };

  // The block the + and the handle are beside.
  let target: Block | null = null;
  if (menu) {
    const node = state.doc.nodeAt(menu.at);
    target = node && { pos: menu.at, node };
  } else if (hovered?.isConnected) {
    target = blockOfDom(view, hovered);
  }
  if (!target && !menu && hasFocus && selection.empty) {
    const { parent } = selection.$from;
    const isEmptyLine = parent.type.name === "paragraph" && parent.content.size === 0;
    if (isEmptyLine || isPointerCoarse()) {
      target = blockAt(state, selection.from);
    }
  }
  const controls = target && !drag && !slash ? placeControls(view, column, target) : null;

  const closeMenu = () => setMenu(null);
  const openMenu = (type: OpenMenu["type"], button: HTMLElement) => {
    if (!target) {
      return;
    }
    const rect = button.getBoundingClientRect();
    setMenu({ type, at: target.pos, x: rect.left, y: rect.bottom + 4, returnTo: button });
  };

  const menuItems = (open: OpenMenu): MenuEntry[] => {
    if (open.type === "insert") {
      return INSERT_ACTIONS.map((id) => ({
        id,
        label: t(FORMAT_LABELS[id]),
        icon: FORMAT_ICONS[id],
        hint: MARKDOWN_SHORTCUTS[id],
        onSelect: () => runFormatAction(view, id, { source: "menu", ui: controller, at: open.at }),
      }));
    }
    if (open.type === "turnInto") {
      const current = blockKind(state, open.at);
      return TEXT_BLOCK_KINDS.map((kind) => ({
        id: kind,
        label: t(FORMAT_LABELS[kind]),
        icon: FORMAT_ICONS[kind],
        selected: kind === current,
        disabled: kind !== current && !turnInto(kind, open.at)(state),
        onSelect: () => {
          turnInto(kind, open.at)(view.state, view.dispatch);
          view.focus();
        },
      }));
    }
    const canTurn = TEXT_BLOCK_KINDS.some((kind) => turnInto(kind, open.at)(state));
    return [
      {
        id: "turnInto",
        label: t("markdown.turnInto"),
        icon: <i className="ic-repeat-2" aria-hidden="true" />,
        disabled: !canTurn,
        onSelect: () => setMenu({ ...open, type: "turnInto" }),
      },
      MENU_SEPARATOR,
      ...BLOCK_ACTIONS.map((id) => ({
        id,
        label: t(FORMAT_LABELS[id]),
        icon: FORMAT_ICONS[id],
        shortcut: FORMAT_KEYS[id],
        destructive: id === "delete",
        disabled: !canRunFormatAction(view, id, "menu", open.at),
        onSelect: () => runFormatAction(view, id, { source: "menu", ui: controller, at: open.at }),
      })),
    ];
  };

  const startBlockDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    suppressClickRef.current = false;
    if (!target) {
      return;
    }
    const $pos = state.doc.resolve(target.pos);
    const start = $pos.start();
    const positions: number[] = [];
    $pos.parent.forEach((child, offset) => {
      if (child.type.name !== "footnote_definition") {
        positions.push(start + offset);
      }
    });
    const key = String(positions.indexOf(target.pos));
    view.dispatch(
      state.tr.setMeta(blockDragKey, { positions, offsets: {}, dragged: key, isSettling: false, isReducedMotion }),
    );
    startDrag(key, event);
  };

  const local = (box: Box) => toLocal(column, box);

  return (
    <>
      {controls && (
        <div
          className="absolute z-10 flex items-center gap-0.5"
          style={{ left: controls.left, width: controls.width, top: controls.top, height: CONTROLS_HEIGHT_PX }}
        >
          <Tooltip text={t("markdown.addBlock")} position="bottom">
            {(bubbleId) => (
              <button
                type="button"
                aria-label={t("markdown.addBlock")}
                aria-describedby={bubbleId}
                aria-haspopup="menu"
                aria-expanded={menu?.type === "insert" || undefined}
                onClick={(event) => openMenu("insert", event.currentTarget)}
                className="icon-button size-5 rounded text-[15px]"
              >
                <i className="ic-plus" aria-hidden="true" />
              </button>
            )}
          </Tooltip>
          <Tooltip text={t("markdown.blockOptions")} position="bottom">
            {(bubbleId) => (
              <button
                type="button"
                aria-label={t("markdown.blockOptions")}
                aria-describedby={bubbleId}
                aria-haspopup="menu"
                aria-expanded={menu?.type === "block" || menu?.type === "turnInto" || undefined}
                onPointerDown={startBlockDrag}
                onClick={(event) => {
                  if (suppressClickRef.current) {
                    suppressClickRef.current = false;
                    return;
                  }
                  if (blockDragKey.getState(view.state)) {
                    view.dispatch(view.state.tr.setMeta(blockDragKey, null));
                  }
                  openMenu("block", event.currentTarget);
                }}
                className="icon-button size-5 cursor-grab rounded text-[15px] active:cursor-grabbing"
              >
                <i className="ic-grip-vertical" aria-hidden="true" />
              </button>
            )}
          </Tooltip>
        </div>
      )}

      {!drag && !slash && <TableControls view={view} column={column} />}

      {menu && (
        <Menu
          key={menu.type}
          label={
            menu.type === "insert"
              ? t("markdown.insertBlock")
              : menu.type === "block"
                ? t("markdown.blockOptions")
                : t("markdown.turnInto")
          }
          items={menuItems(menu)}
          x={menu.x}
          y={menu.y}
          onClose={closeMenu}
          returnFocusTo={menu.returnTo}
        />
      )}

      {slash && slashOptions.length > 0 && (
        <SlashMenu
          view={view}
          id={slashMenuId}
          items={slashOptions}
          index={slash.index}
          at={local(coordsAt(view, slash.from) ?? { left: 0, top: 0, right: 0, bottom: 0 })}
          onChoose={(id) => chooseSlashItem(view, id, controller)}
        />
      )}

      {isBarShown && (
        <FormatBar
          view={view}
          controller={controller}
          from={local(coordsAt(view, selection.from) ?? { left: 0, top: 0, right: 0, bottom: 0 })}
          to={local(coordsAt(view, selection.to) ?? { left: 0, top: 0, right: 0, bottom: 0 })}
          onFocusChange={(isFocused) => setFocusedPart(isFocused ? "bar" : null)}
        />
      )}

      {isPopoverShown && (
        <LinkPopover
          link={link}
          at={local(coordsAt(view, link.from) ?? { left: 0, top: 0, right: 0, bottom: 0 })}
          canOpen={canOpen(link.href)}
          onOpen={() => openHref(link.href)}
          onEdit={() => setLinkFields({ ...link, wasLink: true })}
          onRemove={() => {
            removeLink(view, link);
            view.focus();
          }}
          onDismiss={() => {
            setDismissedLink(link.from);
            view.focus();
          }}
          onFocusChange={(isFocused) => setFocusedPart(isFocused ? "popover" : null)}
        />
      )}

      {linkFields && (
        <LinkFieldsForm
          fields={linkFields}
          at={local(coordsAt(view, linkFields.from) ?? { left: 0, top: 0, right: 0, bottom: 0 })}
          onApply={(text, href) => {
            setLinkFields(null);
            if (href.trim() !== "") {
              writeLink(view, { ...linkFields, text, href });
            } else if (linkFields.wasLink) {
              removeLink(view, linkFields);
            }
            view.focus();
          }}
          onCancel={() => {
            setLinkFields(null);
            view.focus();
          }}
        />
      )}

      {imageAt !== null && imageNode && (
        <ImagePopover
          key={imageAt}
          src={imageNode.attrs.src as string}
          alt={imageNode.attrs.alt as string}
          isNew={imageAt === newImageAt}
          at={local(imageBox(view, imageAt))}
          onApply={(attrs) => {
            const node = view.state.doc.nodeAt(imageAt);
            if (node?.type.name !== "image" || (node.attrs.src === attrs.src && node.attrs.alt === attrs.alt)) {
              return;
            }
            const tr = view.state.tr.setNodeMarkup(imageAt, undefined, { ...node.attrs, ...attrs });
            view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, imageAt)));
          }}
          onRemove={() => {
            setNewImageAt(null);
            const node = view.state.doc.nodeAt(imageAt);
            if (node?.type.name === "image") {
              view.dispatch(view.state.tr.delete(imageAt, imageAt + node.nodeSize));
            }
            view.focus();
          }}
          onClose={(returnToEditor) => {
            setNewImageAt(null);
            const node = view.state.doc.nodeAt(imageAt);
            // An image left without a path was only just added, so closing takes it away.
            if (node?.type.name === "image" && node.attrs.src === "") {
              view.dispatch(view.state.tr.delete(imageAt, imageAt + node.nodeSize));
            } else if (returnToEditor) {
              setDismissedImage(imageAt);
            }
            if (returnToEditor) {
              view.focus();
            }
          }}
          onFocusChange={(isFocused) => setFocusedPart(isFocused ? "image" : null)}
        />
      )}
    </>
  );
}

function linkUnder(view: EditorView, target: Node): LinkRange | null {
  try {
    return linkAt(view.state, view.posAtDOM(target, 0));
  } catch {
    return null;
  }
}

function imageBox(view: EditorView, at: number): Box {
  const dom = view.nodeDOM(at);
  return dom instanceof Element ? dom.getBoundingClientRect() : { left: 0, top: 0, right: 0, bottom: 0 };
}

/** Where the + and the handle go: left of the block, centred on its first line. */
function placeControls(
  view: EditorView,
  column: HTMLElement,
  block: Block,
): { left: number; width: number; top: number } | null {
  const dom = view.nodeDOM(block.pos);
  if (!(dom instanceof HTMLElement)) {
    return null;
  }
  const rect = toLocal(column, dom.getBoundingClientRect());
  let lineCenter = rect.top + CONTROLS_HEIGHT_PX / 2;
  let textAt = -1;
  block.node.descendants((node, pos) => {
    if (textAt === -1 && node.isTextblock) {
      textAt = block.pos + 1 + pos + 1;
    }
    return textAt === -1;
  });
  if (block.node.isTextblock) {
    textAt = block.pos + 1;
  }
  const line = textAt === -1 ? null : coordsAt(view, textAt);
  if (line && line.bottom > line.top) {
    const local = toLocal(column, line);
    lineCenter = (local.top + local.bottom) / 2;
  }
  const marker = block.node.type.name === "list_item" ? LIST_MARKER_PX : 0;
  // The box runs from the controls to the block's edge, past the marker, so the pointer stays over the
  // column, and the block stays hovered, all the way from the text to the buttons.
  return {
    left: rect.left - marker - CONTROLS_WIDTH_PX,
    width: marker + CONTROLS_WIDTH_PX,
    top: lineCenter - CONTROLS_HEIGHT_PX / 2,
  };
}

const POPOVER_CLASS =
  "card soft floating flat absolute z-20 flex items-center gap-0.5 p-1 text-[13px] leading-5 [--ui-radius-surface:8px]";

interface SlashMenuProps {
  view: EditorView;
  id: string;
  items: readonly (typeof INSERT_ACTIONS)[number][];
  index: number;
  at: Box;
  onChoose: (id: (typeof INSERT_ACTIONS)[number]) => void;
}

/**
 * The insert menu `/` opens at the cursor. The cursor stays in the editor, which moves through the
 * list with the arrow keys and names the highlighted item, so it is a list the editor controls
 * rather than a menu that takes focus.
 */
function SlashMenu({ view, id, items, index, at, onChoose }: SlashMenuProps) {
  const listRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [index]);
  return (
    <div
      ref={listRef}
      id={id}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the editor's popup listbox; a native select can't hold rich options or follow the editor's arrow keys
      role="listbox"
      aria-label={t("markdown.insertBlock")}
      className="card soft floating flat absolute z-20 flex max-h-72 min-w-56 flex-col overflow-y-auto p-1 text-[13px] leading-5 [--ui-radius-surface:8px]"
      style={{ left: at.left, top: at.bottom + 4 }}
    >
      {items.map((item, itemIndex) => (
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- the editor's keys choose the item, as the list's controller
        <div
          key={item}
          id={`${id}-${itemIndex}`}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an option of the custom listbox above
          role="option"
          tabIndex={-1}
          aria-selected={itemIndex === index}
          // The press would take focus from the editor, which keeps the cursor and the keys.
          onMouseDown={(event) => event.preventDefault()}
          onMouseMove={() => {
            const slash = slashKey.getState(view.state);
            if (slash && slash.index !== itemIndex) {
              view.dispatch(view.state.tr.setMeta(slashKey, { ...slash, index: itemIndex }));
            }
          }}
          onClick={() => onChoose(item)}
          className="aria-selected:bg-selected text-text flex min-h-7 cursor-pointer items-center gap-2 rounded px-2"
        >
          <span aria-hidden="true" className="flex w-4 flex-none justify-center text-sm">
            {FORMAT_ICONS[item]}
          </span>
          <span className="flex-1 whitespace-nowrap">{t(FORMAT_LABELS[item])}</span>
          {MARKDOWN_SHORTCUTS[item] && (
            <kbd aria-hidden="true" className="text-text-faint ml-6 flex-none font-mono text-xs">
              {MARKDOWN_SHORTCUTS[item]}
            </kbd>
          )}
        </div>
      ))}
    </div>
  );
}

interface FormatBarProps {
  view: EditorView;
  controller: ChromeController;
  from: Box;
  to: Box;
  onFocusChange: (isFocused: boolean) => void;
}

/** The format bar above a selection. Pressing a button keeps the selection and the focus in the editor. */
function FormatBar({ view, controller, from, to, onFocusChange }: FormatBarProps) {
  const { state } = view;
  const isOneLine = Math.abs(from.top - to.top) < 4;
  const center = isOneLine ? (from.left + to.right) / 2 : from.left;
  const style: CSSProperties = { left: Math.max(center, 0), top: Math.min(from.top, to.top) - 8 };
  return (
    <div
      role="toolbar"
      aria-label={t("markdown.formatBar")}
      tabIndex={-1}
      className={`${POPOVER_CLASS} -translate-x-1/2 -translate-y-full`}
      style={style}
      onFocus={() => onFocusChange(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onFocusChange(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          view.focus();
        }
      }}
    >
      {MARK_ACTIONS.map((id) => {
        const mark = MARK_TYPES[id];
        const isPressed = mark ? isWholeRangeMarked(state, state.schema.marks[mark]) : undefined;
        const isEnabled = id === "link" ? canLinkSelection(state) : canRunFormatAction(view, id, "menu");
        const shortcut = FORMAT_KEYS[id];
        return (
          <Tooltip key={id} text={t(FORMAT_LABELS[id])} shortcut={shortcut} position="top">
            {(bubbleId) => (
              <button
                type="button"
                aria-label={t(FORMAT_LABELS[id])}
                aria-describedby={bubbleId}
                aria-keyshortcuts={shortcut ? toAriaShortcut(shortcut) : undefined}
                aria-pressed={isPressed}
                disabled={!isEnabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => runFormatAction(view, id, { source: "menu", ui: controller })}
                className="icon-button size-7 text-base"
              >
                {FORMAT_ICONS[id]}
              </button>
            )}
          </Tooltip>
        );
      })}
    </div>
  );
}

interface LinkPopoverProps {
  link: LinkRange;
  at: Box;
  canOpen: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onDismiss: () => void;
  onFocusChange: (isFocused: boolean) => void;
}

/** A link's popover under it: its destination, and Open, Edit, and Remove Link. */
function LinkPopover({ link, at, canOpen, onOpen, onEdit, onRemove, onDismiss, onFocusChange }: LinkPopoverProps) {
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape returns to the editor from the popover's buttons
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a popover over the text that leaves the editor usable; a native dialog brings its own focus and placement rules
      role="dialog"
      aria-label={t("commands.format.link")}
      className={POPOVER_CLASS}
      style={{ left: at.left, top: at.bottom + 6 }}
      onFocus={() => onFocusChange(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onFocusChange(false);
        }
      }}
      onKeyDown={(event: ReactKeyboardEvent) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onDismiss();
        }
      }}
    >
      <span className="text-text-muted max-w-64 truncate px-1.5" title={link.href}>
        {link.href}
      </span>
      {canOpen && (
        <PopoverButton label={t("markdown.openLink")} onMouseDown={keepFocus} onClick={onOpen}>
          <i className="ic-external-link" aria-hidden="true" />
        </PopoverButton>
      )}
      <PopoverButton label={t("markdown.editLink")} onMouseDown={keepFocus} onClick={onEdit}>
        <i className="ic-pencil" aria-hidden="true" />
      </PopoverButton>
      <PopoverButton label={t("markdown.removeLink")} onMouseDown={keepFocus} onClick={onRemove}>
        <i className="ic-unlink" aria-hidden="true" />
      </PopoverButton>
    </div>
  );
}

function PopoverButton({
  label,
  onMouseDown,
  onClick,
  children,
}: {
  label: string;
  onMouseDown: (event: { preventDefault: () => void }) => void;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip text={label} position="bottom">
      {(bubbleId) => (
        <button
          type="button"
          aria-label={label}
          aria-describedby={bubbleId}
          onMouseDown={onMouseDown}
          onClick={onClick}
          className="icon-button size-7 text-base"
        >
          {children}
        </button>
      )}
    </Tooltip>
  );
}

/** Closes a floating form when focus leaves it, and on Escape, and applies it on Enter. */
function formKeys(onApply: () => void, onCancel: () => void) {
  return {
    onKeyDown: (event: ReactKeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        onApply();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    },
    onBlur: (event: ReactFocusEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        onCancel();
      }
    },
  };
}

interface LinkFieldsFormProps {
  fields: LinkFields;
  at: Box;
  onApply: (text: string, href: string) => void;
  onCancel: () => void;
}

/** A link's two fields, its text and its destination: Enter applies them, Escape cancels. */
function LinkFieldsForm({ fields, at, onApply, onCancel }: LinkFieldsFormProps) {
  const [text, setText] = useState(fields.text);
  const [href, setHref] = useState(fields.href);
  const isDone = useRef(false);
  const once = (run: () => void) => () => {
    if (!isDone.current) {
      isDone.current = true;
      run();
    }
  };
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a popover over the text that leaves the editor usable; a native dialog brings its own focus and placement rules
      role="dialog"
      aria-label={t("markdown.linkFields")}
      className={`${POPOVER_CLASS} w-80 flex-col items-stretch gap-1 p-2`}
      style={{ left: at.left, top: at.bottom + 6 }}
      {...formKeys(
        once(() => onApply(text, href)),
        once(onCancel),
      )}
    >
      <input
        aria-label={t("markdown.linkText")}
        placeholder={t("markdown.linkText")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="ipt min-w-0 text-[13px]"
      />
      <input
        aria-label={t("markdown.linkDestination")}
        placeholder="https://"
        value={href}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the fields open from a key or a button to be typed in
        autoFocus
        onChange={(event) => setHref(event.target.value)}
        className="ipt min-w-0 text-[13px]"
      />
    </div>
  );
}

interface ImagePopoverProps {
  src: string;
  alt: string;
  /** Whether the image was just added, so the popover opens with its path to type. */
  isNew: boolean;
  at: Box;
  /** Writes the image's path and alt text, as the fields hold them. */
  onApply: (attrs: { src: string; alt: string }) => void;
  onRemove: () => void;
  /** Called as the popover goes: on Escape, which returns to the editor, or as focus leaves it, for a new image. */
  onClose: (returnToEditor: boolean) => void;
  onFocusChange: (isFocused: boolean) => void;
}

/**
 * An image's popover under it: its path and its alt text, each written as Enter is pressed or the
 * field is left, and Remove Image. Escape leaves the image as it was.
 */
function ImagePopover({ src, alt, isNew, at, onApply, onRemove, onClose, onFocusChange }: ImagePopoverProps) {
  const [path, setPath] = useState(src);
  const [text, setText] = useState(alt);
  // The image can change while the popover shows, as Undo does.
  useEffect(() => setPath(src), [src]);
  useEffect(() => setText(alt), [alt]);
  const isCancelled = useRef(false);
  const apply = () => {
    if (!isCancelled.current && path.trim() !== "") {
      onApply({ src: path.trim(), alt: text });
    }
  };
  const fieldKeys = {
    onKeyDown: (event: ReactKeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        apply();
      }
    },
    onBlur: apply,
  };
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape returns to the editor from the popover's fields
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a popover over the text that leaves the editor usable; a native dialog brings its own focus and placement rules
      role="dialog"
      aria-label={t("markdown.imagePopover")}
      className={`${POPOVER_CLASS} w-80 p-2`}
      style={{ left: at.left, top: at.bottom + 6 }}
      // Before the press moves focus out of the editor, which would hide the popover first.
      onMouseDownCapture={() => onFocusChange(true)}
      onFocus={() => onFocusChange(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onFocusChange(false);
          if (isNew && !isCancelled.current) {
            onClose(false);
          }
        }
      }}
      onKeyDown={(event: ReactKeyboardEvent) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          isCancelled.current = true;
          onClose(true);
        }
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <input
          aria-label={t("markdown.imagePath")}
          placeholder="images/photo.png"
          value={path}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- a new image's popover opens to have its path typed
          autoFocus={isNew}
          onChange={(event) => setPath(event.target.value)}
          className="ipt min-w-0 text-[13px]"
          {...fieldKeys}
        />
        <input
          aria-label={t("markdown.altText")}
          placeholder={t("markdown.altText")}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="ipt min-w-0 text-[13px]"
          {...fieldKeys}
        />
      </div>
      <PopoverButton
        label={t("markdown.removeImage")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          isCancelled.current = true;
          onRemove();
        }}
      >
        <i className="ic-trash-2" aria-hidden="true" />
      </PopoverButton>
    </div>
  );
}

interface MarkdownOutlineProps {
  store: ViewStore;
  scrollRef: RefObject<HTMLElement | null>;
}

/**
 * The note's outline at the view's right edge: a dash per heading, shorter for each deeper level,
 * that opens into the headings' names under the pointer or focus, the heading in view marked.
 * Shown for two headings or more in a note longer than its view, which has somewhere to go; the
 * stylesheet shows it only where the margin has room.
 *
 * @param props - The editor it follows, and the container the note scrolls in.
 * @returns The outline, or nothing.
 */
export function MarkdownOutline({ store, scrollRef }: MarkdownOutlineProps) {
  const view = useView(store);
  const [active, setActive] = useState(0);
  const [isLong, setIsLong] = useState(false);
  const headings = view ? headingsOf(view.state) : [];
  const headingsRef = useRef(headings);
  headingsRef.current = headings;

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) {
      return undefined;
    }
    const follow = () => {
      const current = store.view;
      if (!current) {
        return;
      }
      const top = scroller.getBoundingClientRect().top + 64;
      let index = 0;
      headingsRef.current.forEach((heading, each) => {
        const dom = current.nodeDOM(heading.pos);
        if (dom instanceof Element && dom.getBoundingClientRect().top <= top) {
          index = each;
        }
      });
      setActive(index);
    };
    follow();
    scroller.addEventListener("scroll", follow, { passive: true });
    // The note is long when it scrolls; its height changes as it is typed, and the view's as it resizes.
    const measure = () => setIsLong(scroller.scrollHeight > scroller.clientHeight + 1);
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(scroller);
    for (const child of scroller.children) {
      observer?.observe(child);
    }
    return () => {
      scroller.removeEventListener("scroll", follow);
      observer?.disconnect();
    };
  }, [scrollRef, store, headings.length]);

  if (!view || headings.length < 2 || !isLong) {
    return null;
  }
  const topLevel = Math.min(...headings.map((heading) => heading.level));
  return (
    <div className="markdown-outline-anchor sticky top-0 z-10 h-0">
      <div className="relative">
        <nav aria-label={t("markdown.outline")} className="markdown-outline">
          <ul>
            {headings.map((heading, index) => (
              <li key={heading.pos}>
                <button
                  type="button"
                  data-level={heading.level}
                  aria-current={index === active ? "location" : undefined}
                  onClick={() => {
                    const dom = view.nodeDOM(heading.pos);
                    if (dom instanceof Element) {
                      dom.scrollIntoView({ block: "start" });
                    }
                    setActive(index);
                  }}
                  className="markdown-outline-entry"
                  style={{ "--outline-indent": heading.level - topLevel } as CSSProperties}
                >
                  <span aria-hidden="true" className="markdown-outline-dash" />
                  <span className="markdown-outline-label">{heading.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
