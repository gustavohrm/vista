import type { FormatActionId } from "./actions";

/** A rich text editor on screen, as the Format commands reach it. */
export interface RichTextEditor {
  /** Runs a Format action where the editor's cursor is, as its key or the palette does. */
  runFormat: (id: FormatActionId) => void;
}

const editors = new WeakMap<Element, RichTextEditor>();

/**
 * Makes an editor findable from its element, so a command run from the palette reaches it.
 *
 * @param element - The editor's editable element.
 * @param editor - The editor.
 * @returns A function that forgets it.
 */
export function registerRichTextEditor(element: Element, editor: RichTextEditor): () => void {
  editors.set(element, editor);
  return () => {
    if (editors.get(element) === editor) {
      editors.delete(element);
    }
  };
}

/**
 * Finds the rich text editor an element belongs to.
 *
 * @param element - An element in the editor, such as the focused one, or the editor's element.
 * @returns The editor, or null when the element is in none.
 */
export function findRichTextEditor(element: Element | null): RichTextEditor | null {
  const root = element?.closest(".ProseMirror");
  return (root && editors.get(root)) ?? null;
}
