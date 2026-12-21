import { act, fireEvent, render, waitFor } from "@testing-library/react";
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

function placeCursor(editable: HTMLElement, text: string, offset = text.length) {
  const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.textContent?.indexOf(text) ?? -1;
    if (at >= 0) {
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
      return;
    }
  }
  throw new Error(`"${text}" is not shown`);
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
});
