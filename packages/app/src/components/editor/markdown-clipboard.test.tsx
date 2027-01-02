import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { MarkdownEditor } from "./markdown-editor";

async function renderEditor(content: string, props: Partial<ComponentProps<typeof MarkdownEditor>> = {}) {
  const onChange = vi.fn();
  const onReady = vi.fn();
  const { container } = render(<MarkdownEditor content={content} onChange={onChange} onReady={onReady} {...props} />);
  await waitFor(() => expect(onReady).toHaveBeenCalled());
  const editable = container.querySelector<HTMLElement>(".ProseMirror")!;
  return { editable, onChange, written: () => onChange.mock.lastCall?.[0] as string | undefined };
}

function textAt(editable: HTMLElement, text: string): { node: Text; at: number } {
  const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.textContent?.indexOf(text) ?? -1;
    if (at >= 0) {
      return { node: node as Text, at };
    }
  }
  throw new Error(`"${text}" is not shown`);
}

/** Selects from the start of `from` to the end of `to`, which may be in different text, as a drag would. */
function select(editable: HTMLElement, from: string, to = from) {
  const start = textAt(editable, from);
  const end = textAt(editable, to);
  const range = document.createRange();
  range.setStart(start.node, start.at);
  range.setEnd(end.node, end.at + to.length);
  act(() => {
    editable.focus();
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
}

function placeCursor(editable: HTMLElement, text: string, offset = text.length) {
  const { node, at } = textAt(editable, text);
  const range = document.createRange();
  range.setStart(node, at + offset);
  range.collapse(true);
  act(() => {
    editable.focus();
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
}

/** A clipboard or drag's data, as the browser gives it to a paste or drop. */
function transfer(data: Record<string, string>, files: File[] = []) {
  return {
    types: [...Object.keys(data), ...(files.length > 0 ? ["Files"] : [])],
    files,
    items: [],
    getData: (type: string) => data[type] ?? "",
    setData: () => {},
    clearData: () => {},
  };
}

/** Copies the selection, returning what the editor put on the clipboard. */
function copy(editable: HTMLElement): Record<string, string> {
  const data: Record<string, string> = {};
  fireEvent.copy(editable, {
    clipboardData: {
      ...transfer({}),
      setData: (type: string, value: string) => {
        data[type] = value;
      },
      clearData: () => {},
    },
  });
  return data;
}

/** Opens `content` with the cursor on a new line after it, where a paste goes. */
async function onNewLine(content = "Intro") {
  const rendered = await renderEditor(content);
  placeCursor(rendered.editable, content);
  await userEvent.setup().keyboard("{Enter}");
  return rendered;
}

const png = (name = "photo.png") => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });

describe("the rich view's clipboard", () => {
  describe("pasting or dropping an image file", () => {
    it("inserts the image where it was pasted, at the path the note's owner saved it to", async () => {
      const onAddImage = vi.fn(async () => "assets/Trip-1.png");
      const { editable, written } = await renderEditor("Look here", { onAddImage });
      placeCursor(editable, "Look ");

      fireEvent.paste(editable, { clipboardData: transfer({}, [png()]) });

      await waitFor(() => expect(written()).toBe("Look ![](assets/Trip-1.png)here\n"));
      expect(onAddImage).toHaveBeenCalledWith(expect.objectContaining({ name: "photo.png" }));
    });

    it("inserts each of several files, in order", async () => {
      let n = 0;
      const onAddImage = vi.fn(async () => `assets/Trip-${++n}.png`);
      const { editable, written } = await renderEditor("Look here", { onAddImage });
      placeCursor(editable, "Look ");

      fireEvent.paste(editable, { clipboardData: transfer({}, [png("a.png"), png("b.png")]) });

      await waitFor(() => expect(written()).toBe("Look ![](assets/Trip-1.png)![](assets/Trip-2.png)here\n"));
    });

    it("inserts an image dropped on the note", async () => {
      const onAddImage = vi.fn(async () => "assets/Trip-1.png");
      const { editable, written } = await renderEditor("Look here", { onAddImage });
      placeCursor(editable, "Look ");

      fireEvent.drop(editable, { dataTransfer: transfer({}, [png()]) });

      await waitFor(() => expect(written()).toBe("Look ![](assets/Trip-1.png)here\n"));
    });

    it("inserts nothing when the owner refuses the file", async () => {
      const onAddImage = vi.fn(async () => null);
      const { editable, onChange } = await renderEditor("Look here", { onAddImage });
      placeCursor(editable, "Look ");

      fireEvent.paste(editable, { clipboardData: transfer({}, [png()]) });

      await waitFor(() => expect(onAddImage).toHaveBeenCalled());
      await act(async () => {});
      expect(onChange).not.toHaveBeenCalled();
    });

    it("leaves a paste with text beside its files, as a word processor's, to the text", async () => {
      const onAddImage = vi.fn(async () => "assets/Trip-1.png");
      const { editable, written } = await renderEditor("Look here", { onAddImage });
      placeCursor(editable, "Look ");

      fireEvent.paste(editable, { clipboardData: transfer({ "text/plain": "and " }, [png()]) });

      await waitFor(() => expect(written()).toBe("Look and here\n"));
      expect(onAddImage).not.toHaveBeenCalled();
    });
  });

  describe("pasting text", () => {
    it("reads Markdown text as Markdown", async () => {
      const { editable, written } = await onNewLine();

      fireEvent.paste(editable, { clipboardData: transfer({ "text/plain": "## Plan\n\nSee **this**." }) });

      await waitFor(() => expect(written()).toBe("Intro\n\n## Plan\n\nSee **this**.\n"));
    });

    it("reads Markdown pasted inside a line into the line", async () => {
      const { editable, written } = await renderEditor("Look here");
      placeCursor(editable, "Look ");

      fireEvent.paste(editable, { clipboardData: transfer({ "text/plain": "**bold**" }) });

      await waitFor(() => expect(written()).toBe("Look **bold**here\n"));
    });

    it("pastes text with no Markdown in it as paragraphs", async () => {
      const { editable, written } = await onNewLine();

      fireEvent.paste(editable, { clipboardData: transfer({ "text/plain": "one\ntwo" }) });

      await waitFor(() => expect(written()).toBe("Intro\n\none\n\ntwo\n"));
    });

    it("pastes Markdown as plain text with Ctrl+Shift+V", async () => {
      const { editable, written } = await onNewLine();

      fireEvent.keyDown(editable, { key: "Shift", keyCode: 16, shiftKey: true });
      fireEvent.keyDown(editable, { key: "V", keyCode: 86, ctrlKey: true, shiftKey: true });
      fireEvent.paste(editable, { clipboardData: transfer({ "text/plain": "## Plan" }) });
      fireEvent.keyUp(editable, { key: "Shift", keyCode: 16 });

      await waitFor(() => expect(written()).toBe("Intro\n\n\\## Plan\n"));
      expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    });

    it("pastes into a code block as it is", async () => {
      const { editable, written } = await renderEditor("```\ncode\n```");
      placeCursor(editable, "code");

      fireEvent.paste(editable, { clipboardData: transfer({ "text/plain": " **kept**" }) });

      await waitFor(() => expect(written()).toBe("```\ncode **kept**\n```\n"));
    });
  });

  describe("pasting a URL over selected text", () => {
    const url = { "text/plain": "https://example.com" };

    it("pastes it as plain text with Ctrl+Shift+V", async () => {
      const { editable, written } = await renderEditor("Hello world\n");
      select(editable, "world");

      fireEvent.keyDown(editable, { key: "V", keyCode: 86, ctrlKey: true, shiftKey: true });
      fireEvent.paste(editable, { clipboardData: transfer(url) });

      // The backslash keeps the text from reading as a link.
      await waitFor(() => expect(written()).toBe("Hello https\\://example.com\n"));
    });

    it("replaces text in a code block, which takes no link", async () => {
      const { editable, written } = await renderEditor("```\nsome code\n```\n");
      select(editable, "code");

      fireEvent.paste(editable, { clipboardData: transfer(url) });

      await waitFor(() => expect(written()).toBe("```\nsome https://example.com\n```\n"));
    });
  });

  describe("pasting HTML", () => {
    it("converts it into blocks and marks, dropping what has no counterpart and keeping its text", async () => {
      const { editable, written } = await onNewLine();

      fireEvent.paste(editable, {
        clipboardData: transfer({
          "text/html":
            '<h2 style="color: red">Plan</h2><p>See <b>this</b> and <span style="color: red">red</span> <font>words</font>.</p>',
          "text/plain": "Plan\nSee this and red words.",
        }),
      });

      await waitFor(() => expect(written()).toBe("Intro\n\n## Plan\n\nSee **this** and red words.\n"));
    });

    it("never takes raw HTML from it", async () => {
      const { editable, written } = await onNewLine();

      fireEvent.paste(editable, {
        clipboardData: transfer({
          "text/html": '<p>Hi <span data-type="html" data-value="&lt;img src=x onerror=alert(1)&gt;">x</span>there</p>',
          "text/plain": "Hi there",
        }),
      });

      await waitFor(() => expect(written()).toBe("Intro\n\nHi there\n"));
    });
  });

  describe("copying", () => {
    it("puts the Markdown on the clipboard as text, with the rendered HTML beside it", async () => {
      const { editable } = await renderEditor("Some **bold** text\n\n- one\n- two");
      select(editable, "bold", "one");

      const data = copy(editable);

      expect(data["text/plain"]).toBe("**bold** text\n\n- one");
      expect(data["text/html"]).toContain("<strong>bold</strong>");
    });

    it("pastes what it copied back with the note's own HTML", async () => {
      const { editable, written } = await renderEditor("Press <kbd>K</kbd> now\n\nEnd");
      select(editable, "Press", "now");
      const data = copy(editable);
      placeCursor(editable, "End");

      fireEvent.paste(editable, { clipboardData: transfer(data) });

      await waitFor(() => expect(written()).toBe("Press <kbd>K</kbd> now\n\nEndPress <kbd>K</kbd> now\n"));
    });
  });
});
