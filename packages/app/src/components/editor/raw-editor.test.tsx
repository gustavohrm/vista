import { EditorView } from "@codemirror/view";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { i18n } from "../../i18n";
import type { FindTarget } from "./find-target";
import { DEFAULT_RAW_EDITOR_OPTIONS, RawEditor } from "./raw-editor";
import type { RawEditorStateCache } from "./raw-editor";

type RawEditorProps = ComponentProps<typeof RawEditor>;

function renderEditor(overrides: Partial<RawEditorProps> = {}) {
  const props: RawEditorProps = {
    documentKey: "ws:a.txt",
    content: "first line\nsecond line",
    fileName: "a.txt",
    onChange: vi.fn(),
    onCursorChange: vi.fn(),
    stateCache: new Map(),
    ...overrides,
  };
  const result = render(<RawEditor {...props} />);
  return {
    ...result,
    props,
    rerenderWith: (next: Partial<RawEditorProps>) => {
      Object.assign(props, next);
      result.rerender(<RawEditor {...props} />);
    },
  };
}

function getEditor(fileName = "a.txt"): HTMLElement {
  return screen.getByRole("textbox", { name: `Raw text content of ${fileName}` });
}

function getView(fileName = "a.txt"): EditorView {
  const view = EditorView.findFromDOM(getEditor(fileName));
  if (!view) {
    throw new Error("The raw editor has no CodeMirror view.");
  }
  return view;
}

describe("RawEditor", () => {
  it("reports each edit with the full text", async () => {
    const user = userEvent.setup();
    const { props } = renderEditor();

    await user.click(getEditor());
    await user.keyboard("{Control>}{End}{/Control}!");

    expect(props.onChange).toHaveBeenLastCalledWith("first line\nsecond line!");
  });

  it("does not undo newer typing when the buffer echoes an older edit late", () => {
    const { props, rerenderWith } = renderEditor({ content: "ab" });
    const view = getView();

    view.dispatch({ changes: { from: 2, insert: "c" } });
    view.dispatch({ changes: { from: 3, insert: "d" } });
    rerenderWith({ content: "abc" });
    rerenderWith({ content: "abcd" });

    expect(view.state.sliceDoc()).toBe("abcd");
    expect(props.onChange).toHaveBeenCalledTimes(2);
  });

  it("applies a buffer change made elsewhere without reporting it as an edit", () => {
    const { props, rerenderWith } = renderEditor({ content: "hello world" });
    const view = getView();
    view.dispatch({ selection: { anchor: 11 } });

    rerenderWith({ content: "hello brave world" });

    expect(view.state.sliceDoc()).toBe("hello brave world");
    expect(view.state.selection.main.head).toBe(17);
    expect(props.onChange).not.toHaveBeenCalled();
  });

  it("restores a tab's selection and undo history when switching back to it", async () => {
    const user = userEvent.setup();
    const stateCache: RawEditorStateCache = new Map();
    const { rerenderWith } = renderEditor({ stateCache });
    await user.click(getEditor());
    await user.keyboard("{Control>}{End}{/Control}!");
    const editedContent = getView().state.sliceDoc();

    rerenderWith({ documentKey: "ws:b.txt", fileName: "b.txt", content: "other file" });
    expect(getView("b.txt").state.sliceDoc()).toBe("other file");
    rerenderWith({ documentKey: "ws:a.txt", fileName: "a.txt", content: editedContent });

    expect(getView().state.selection.main.head).toBe(editedContent.length);
    await user.click(getEditor());
    await user.keyboard("{Control>}z{/Control}");
    expect(getView().state.sliceDoc()).toBe("first line\nsecond line");
  });

  it("restores a tab's state after the editor remounts", () => {
    const stateCache: RawEditorStateCache = new Map();
    const { unmount } = renderEditor({ stateCache });
    getView().dispatch({ selection: { anchor: 3, head: 7 } });
    unmount();

    renderEditor({ stateCache });

    expect(getView().state.selection.main).toMatchObject({ anchor: 3, head: 7 });
  });

  it("reports edits made after a remount to the new instance's callback", async () => {
    const user = userEvent.setup();
    const stateCache: RawEditorStateCache = new Map();
    const firstOnChange = vi.fn();
    const { unmount } = renderEditor({ stateCache, onChange: firstOnChange });
    unmount();

    const { props } = renderEditor({ stateCache });
    await user.click(getEditor());
    await user.keyboard("{Control>}{End}{/Control}!");

    expect(props.onChange).toHaveBeenLastCalledWith("first line\nsecond line!");
    expect(firstOnChange).not.toHaveBeenCalled();
  });

  it("keeps CRLF line endings when editing", async () => {
    const user = userEvent.setup();
    const { props } = renderEditor({ content: "a\r\nb" });
    expect(getView().state.doc.line(1).text).toBe("a");

    await user.click(getEditor());
    await user.keyboard("{Control>}{End}{/Control}!");

    expect(props.onChange).toHaveBeenLastCalledWith("a\r\nb!");
  });

  it("follows the buffer when its line endings change elsewhere", () => {
    const { props, rerenderWith } = renderEditor({ content: "a\nb" });

    rerenderWith({ content: "a\r\nb\r\nc" });

    expect(getView().state.doc.lines).toBe(3);
    expect(getView().state.sliceDoc()).toBe("a\r\nb\r\nc");
    expect(props.onChange).not.toHaveBeenCalled();
  });

  it("applies a buffer change after a CRLF line break at the right position", () => {
    const { rerenderWith } = renderEditor({ content: "a\r\nb\r\nc" });

    rerenderWith({ content: "a\r\nB\r\nc" });

    expect(getView().state.doc.line(2).text).toBe("B");
    expect(getView().state.sliceDoc()).toBe("a\r\nB\r\nc");
  });

  it("reports the cursor line, column, and selection length", () => {
    const { props } = renderEditor();

    getView().dispatch({ selection: { anchor: 13, head: 18 } });

    expect(props.onCursorChange).toHaveBeenLastCalledWith({ line: 2, column: 8, selectionLength: 5 });
  });

  it("leaves reserved shortcuts to the app instead of handling them", async () => {
    const user = userEvent.setup();
    renderEditor({ reservedShortcuts: ["Mod+A"] });

    await user.click(getEditor());
    await user.keyboard("{Control>}a{/Control}");

    expect(getView().state.selection.main.empty).toBe(true);
  });

  it("handles keys that are not reserved", async () => {
    const user = userEvent.setup();
    renderEditor({ reservedShortcuts: ["Mod+S"] });

    await user.click(getEditor());
    await user.keyboard("{Control>}a{/Control}");

    expect(getView().state.selection.main).toMatchObject({ from: 0, to: 22 });
  });

  it("starts vim in normal mode when vim is enabled", async () => {
    const user = userEvent.setup();
    const { props } = renderEditor({ options: { ...DEFAULT_RAW_EDITOR_OPTIONS, vim: true } });

    await user.click(getEditor());
    await user.keyboard("x");

    expect(props.onChange).toHaveBeenLastCalledWith("irst line\nsecond line");
  });

  it("reports the vim mode while vim is enabled, and stops when it is turned off", async () => {
    const user = userEvent.setup();
    const onVimModeChange = vi.fn();
    const { rerenderWith } = renderEditor({ options: { ...DEFAULT_RAW_EDITOR_OPTIONS, vim: true }, onVimModeChange });

    await user.click(getEditor());
    expect(onVimModeChange).toHaveBeenLastCalledWith("normal");
    await user.keyboard("i");
    expect(onVimModeChange).toHaveBeenLastCalledWith("insert");

    rerenderWith({ options: DEFAULT_RAW_EDITOR_OPTIONS });
    expect(onVimModeChange).toHaveBeenLastCalledWith(null);
  });

  it("renames the editor in a new language without leaving vim's insert mode", async () => {
    const user = userEvent.setup();
    const { props } = renderEditor({ options: { ...DEFAULT_RAW_EDITOR_OPTIONS, vim: true } });
    await user.click(getEditor());
    await user.keyboard("i");

    await act(() => i18n.setLocale("es"));
    const editor = screen.getByRole("textbox", { name: "Contenido en texto sin formato de a.txt" });
    await user.click(editor);
    await user.keyboard("x");

    // Still in insert mode, "x" types itself; back in normal mode, it would delete a character.
    expect(props.onChange).toHaveBeenLastCalledWith(expect.stringContaining("x"));
  });

  it("announces CodeMirror's phrases in a new language, keeping the selection and undo history", async () => {
    const user = userEvent.setup();
    const { props } = renderEditor();
    await user.click(getEditor());
    await user.keyboard("{Control>}{End}{/Control}!");
    act(() => getView().dispatch({ selection: { anchor: 0, head: 5 } }));

    await act(() => i18n.setLocale("es"));
    const view = EditorView.findFromDOM(
      screen.getByRole("textbox", { name: "Contenido en texto sin formato de a.txt" }),
    );
    if (!view) {
      throw new Error("The raw editor has no CodeMirror view.");
    }
    expect(view.state.phrase("Selection deleted")).toBe("Selección eliminada");
    expect(view.state.phrase("replaced $ matches", 3)).toBe("coincidencias reemplazadas: 3");
    expect(view.state.phrase("replaced match on line $", 2)).toBe("coincidencia reemplazada en la línea 2");
    expect(view.state.selection.main).toMatchObject({ anchor: 0, head: 5 });

    await user.keyboard("{Control>}z{/Control}");
    expect(props.onChange).toHaveBeenLastCalledWith("first line\nsecond line");
  });

  it("moves to a requested position, clamped to the document", () => {
    const onJumpApplied = vi.fn();
    const { rerenderWith } = renderEditor({ onJumpApplied });

    rerenderWith({ pendingJump: { line: 2, column: 3 } });
    expect(getView().state.selection.main.head).toBe(13);
    expect(onJumpApplied).toHaveBeenCalledTimes(1);

    rerenderWith({ pendingJump: { line: 99, column: 99 } });
    expect(getView().state.selection.main.head).toBe(22);
  });

  it("selects a requested length from the position, as a search match opens", () => {
    const { rerenderWith } = renderEditor({});
    rerenderWith({ pendingJump: { line: 2, column: 1, length: 6 } });
    expect(getView().state.selection.main).toMatchObject({ anchor: 11, head: 17 });
  });
});

describe("RawEditor find", () => {
  function renderWithFind(content: string) {
    const ref = createRef<FindTarget>();
    const rendered = renderEditor({ content, ref });
    const target = ref.current;
    if (!target) {
      throw new Error("The raw editor exposes no find target.");
    }
    return { ...rendered, target };
  }

  const query = (text: string) => ({ text, caseSensitive: false, wholeWord: false, regexp: false });

  it("selects the first match and counts all of them", () => {
    const { target } = renderWithFind("one two one ONE");

    const result = target.search(query("one"));

    expect(result).toEqual({ total: 3, current: 1, invalid: false });
    expect(getView().state.selection.main).toMatchObject({ from: 0, to: 3 });
  });

  it("moves between matches and wraps around", () => {
    const { target } = renderWithFind("one two one");
    target.search(query("one"));

    expect(target.findNext()).toMatchObject({ current: 2 });
    expect(target.findNext()).toMatchObject({ current: 1 });
    expect(target.findPrevious()).toMatchObject({ current: 2 });
  });

  it("replaces one match, then all of them", () => {
    const { target, props } = renderWithFind("one two one one");
    target.search(query("one"));

    target.replace("1");
    expect(props.onChange).toHaveBeenLastCalledWith("1 two one one");

    expect(target.replaceAll("1")).toMatchObject({ total: 0 });
    expect(props.onChange).toHaveBeenLastCalledWith("1 two 1 1");
  });

  it("matches a backslash sequence as typed when regex is off", () => {
    const { target } = renderWithFind("a\\nb\nc");

    expect(target.search(query("\\n"))).toMatchObject({ total: 1 });
    expect(getView().state.selection.main).toMatchObject({ from: 1, to: 3 });
  });

  it("reports an invalid regular expression", () => {
    const { target } = renderWithFind("text");

    const result = target.search({ ...query("("), regexp: true });

    expect(result).toMatchObject({ total: 0, invalid: true });
  });
});
