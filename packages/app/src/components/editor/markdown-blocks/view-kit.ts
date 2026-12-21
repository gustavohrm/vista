import type { Node } from "@milkdown/prose/model";
import type { Decoration, EditorView, NodeView } from "@milkdown/prose/view";

import { t } from "../../../i18n";

export type TranslationKey = Parameters<typeof t>[0];

/** A node view constructor, as Milkdown registers one in `nodeViewCtx`. */
export type NodeViewFactory = (
  node: Node,
  view: EditorView,
  getPos: () => number | undefined,
  decorations: readonly Decoration[],
) => NodeView;

/**
 * Names an element a view drew, from a dictionary key kept on it, so a change of interface language
 * can name it again with {@link relabel}.
 */
export function label(element: HTMLElement, key: TranslationKey, as: "aria-label" | "text" = "aria-label"): void {
  if (as === "text") {
    element.dataset.i18nText = key;
    element.textContent = t(key);
  } else {
    element.dataset.i18nLabel = key;
    element.setAttribute("aria-label", t(key));
  }
}

/** Names again, in the interface language in use, every element under `root` that {@link label} named. */
export function relabel(root: ParentNode): void {
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n-label]")) {
    element.setAttribute("aria-label", t(element.dataset.i18nLabel as TranslationKey));
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n-text]")) {
    element.textContent = t(element.dataset.i18nText as TranslationKey);
  }
}

/** Whether an event started inside `element`, so a view can keep ProseMirror from handling it. */
export function isWithin(element: HTMLElement, event: Event): boolean {
  return event.target instanceof globalThis.Node && element.contains(event.target);
}

/** Replaces the attributes of the node a view draws, as one change Undo takes back. */
export function setAttrs(view: EditorView, getPos: () => number | undefined, attrs: Record<string, unknown>): void {
  const position = getPos();
  const node = position === undefined ? null : view.state.doc.nodeAt(position);
  if (position === undefined || !node) {
    return;
  }
  view.dispatch(view.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, ...attrs }));
}

interface MenuItem {
  label: string;
  /** Markup for the item's icon: a literal string, so the icon build finds its class. */
  icon: string;
  isChecked: boolean;
  onSelect: () => void;
}

/**
 * Opens a menu of choices below `anchor`, styled and driven by the keyboard as the app's own menus
 * are: arrow keys, Home, and End move between items, Escape closes it and returns focus to `anchor`,
 * and a click outside closes it.
 *
 * @returns A function that closes the menu.
 */
export function openMenu(anchor: HTMLElement, name: string, items: readonly MenuItem[]): () => void {
  const menu = document.createElement("div");
  menu.className =
    "vista-menu vista-pop card soft floating fixed z-50 flex max-h-[calc(100vh-16px)] min-w-48 flex-col overflow-y-auto p-1 text-[13px] leading-5 [--ui-radius-surface:8px]";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", name);

  const buttons = items.map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className =
      "focus:bg-selected flex min-h-7 w-full flex-none cursor-pointer items-center gap-2 rounded px-2 text-left outline-none text-text";
    button.setAttribute("role", "menuitemradio");
    button.setAttribute("aria-checked", String(item.isChecked));
    button.tabIndex = -1;
    const icon = document.createElement("span");
    icon.className = "flex w-4 flex-none justify-center text-sm";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = item.icon;
    const text = document.createElement("span");
    text.textContent = item.label;
    button.append(icon, text);
    button.addEventListener("click", () => {
      close(false);
      item.onSelect();
    });
    return button;
  });
  menu.append(...buttons);

  const close = (isReturningFocus: boolean) => {
    menu.remove();
    document.removeEventListener("pointerdown", onPointerDown, true);
    anchor.setAttribute("aria-expanded", "false");
    if (isReturningFocus) {
      anchor.focus();
    }
  };
  const onPointerDown = (event: PointerEvent) => {
    if (!isWithin(menu, event) && !isWithin(anchor, event)) {
      close(false);
    }
  };
  menu.addEventListener("keydown", (event) => {
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const moves: Record<string, number> = {
      ArrowDown: (at + 1) % buttons.length,
      ArrowUp: (at - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    };
    if (event.key in moves) {
      event.preventDefault();
      buttons[moves[event.key]!]?.focus();
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close(true);
    }
  });

  document.body.append(menu);
  const box = anchor.getBoundingClientRect();
  menu.style.left = `${Math.round(box.left)}px`;
  menu.style.top = `${Math.round(box.bottom + 4)}px`;
  anchor.setAttribute("aria-expanded", "true");
  document.addEventListener("pointerdown", onPointerDown, true);
  (buttons.find((_, index) => items[index]!.isChecked) ?? buttons[0])?.focus();
  return () => close(false);
}
