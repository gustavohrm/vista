import { redo, selectAll, undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";

/** An Edit menu action, applied to the focused text field or editor. */
export type EditingAction = "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll";

const CODEMIRROR_COMMANDS = { undo, redo, selectAll } as const;

/** Runs an editing action for an element that edits on its own, returning what `runEditingAction` returns. */
export type EditingHandler = (action: EditingAction) => Promise<boolean>;

const handlers = new WeakMap<Element, EditingHandler>();

/**
 * Gives an element its own editing actions, for a control that is not a text field, such as the CSV
 * table's grid, whose cut, copy, paste, undo, and select all act on its cells. The menus' actions
 * reach it while it has focus.
 *
 * @param element - The focusable element; actions reach the handler only while it is the target itself.
 * @param handler - Runs an action.
 * @returns A function that removes the handler.
 */
export function registerEditingHandler(element: Element, handler: EditingHandler): () => void {
  handlers.set(element, handler);
  return () => {
    if (handlers.get(element) === handler) {
      handlers.delete(element);
    }
  };
}

/**
 * Finds the CodeMirror editor an element belongs to.
 *
 * @param element - An element inside the editor, such as the focused one.
 * @returns The editor's view, or null when the element is not in one.
 */
export function findCodeMirrorView(element: Element | null): EditorView | null {
  const root = element?.closest(".cm-editor");
  return root instanceof HTMLElement ? EditorView.findFromDOM(root) : null;
}

/**
 * Applies an editing action to the focused element, as its own key would. CodeMirror gets its own
 * commands: it draws only the lines in view, so the browser's select all and undo would miss the
 * rest. Every other field, including the rendered Markdown editor, gets the browser's commands,
 * which those editors handle as they handle the keys. An element given its own handler with
 * `registerEditingHandler`, such as the CSV table's grid, gets the action instead.
 *
 * @param action - The action to apply.
 * @param target - The element to apply it to. Defaults to the focused element.
 * @returns False when paste could not read the clipboard or insert its text, so the caller can say
 *   how to paste instead; true otherwise, including when focus moved on while the clipboard was read.
 */
export async function runEditingAction(
  action: EditingAction,
  target: Element | null = document.activeElement,
): Promise<boolean> {
  const handler = target ? handlers.get(target) : undefined;
  if (handler) {
    return handler(action);
  }
  const view = findCodeMirrorView(target);
  if (action === "paste") {
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch (err) {
      console.error("Failed to read the clipboard:", err);
      return false;
    }
    // Reading can wait on a permission prompt; text must not land in a field the user moved to since.
    if (target && (!target.isConnected || document.activeElement !== target)) {
      return true;
    }
    if (view) {
      view.dispatch({ ...view.state.replaceSelection(text), userEvent: "input.paste", scrollIntoView: true });
      return true;
    }
    return execCommand("insertText", text);
  }
  if (view && action !== "cut" && action !== "copy") {
    CODEMIRROR_COMMANDS[action](view);
    return true;
  }
  // CodeMirror handles the cut and copy events these raise, as it does for the keys.
  execCommand(action);
  return true;
}

/** Runs a browser editing command, returning false when it is unsupported or did nothing. */
function execCommand(command: string, value?: string): boolean {
  // jsdom has no execCommand. Browsers deprecate it but offer no replacement that keeps undo.
  if (typeof document.execCommand !== "function") {
    return false;
  }
  // oxlint-disable-next-line typescript/no-deprecated -- see above
  return document.execCommand(command, false, value);
}
