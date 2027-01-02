import type { FormatActionId } from "./actions";

/** A rich text editor on screen, as the Format commands reach it. */
export interface RichTextEditor {
  /** Runs a Format action where the editor's cursor is, as its key or the palette does. */
  runFormat: (id: FormatActionId) => void;
  /** Reports the last edit now, if it isn't reported yet: the editor waits for a pause in the typing. */
  flush: () => void;
}

const editors = new Map<Element, RichTextEditor>();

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

/** Reports the edits no rich text editor has reported yet, before something reads or replaces a note's text. */
export function flushRichTextEditors(): void {
  for (const editor of editors.values()) {
    editor.flush();
  }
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
