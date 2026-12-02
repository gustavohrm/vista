import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { DomMatch, RenderedTextEditor } from "./dom-find";
import { MarkdownEditor } from "./markdown-editor";

const TASK_LIST_MARKDOWN = "- [ ] a\n- [x] b\n- c";

/**
 * A match in the first text node under `container` that holds `text`, starting `skip` characters
 * into it, so a match can be told apart from the same word earlier in the node.
 */
function matchOf(container: Element, text: string, skip = 0): DomMatch {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const from = node.textContent?.indexOf(text) ?? -1;
    if (from >= 0) {
      const range = document.createRange();
      range.setStart(node, from + skip);
      range.setEnd(node, from + text.length);
      return { range };
    }
  }
  throw new Error(`"${text}" is not shown`);
}

describe("MarkdownEditor", () => {
  describe("replacing for the find bar", () => {
    async function renderEditable(content: string) {
      const onChange = vi.fn();
      const textEditorRef = createRef<RenderedTextEditor>();
      const { container } = render(
        <MarkdownEditor content={content} onChange={onChange} textEditorRef={textEditorRef} />,
      );
      await waitFor(() => expect(textEditorRef.current).not.toBeNull());
      return { container, onChange, editor: textEditorRef.current! };
    }

    it("replaces matches as one change, keeping the formatting around them", async () => {
      const { container, onChange, editor } = await renderEditable("**bold text** and text");

      editor.replace([
        { match: matchOf(container.querySelector("strong")!, "text"), text: "words" },
        { match: matchOf(container.querySelector("p")!, "and text", 4), text: "more" },
      ]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      expect(onChange.mock.lastCall?.[0]).toBe("**bold words** and more\n");
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it("deletes only the match for an empty replacement", async () => {
      const { container, onChange, editor } = await renderEditable("Keep this");

      editor.replace([{ match: matchOf(container, " this"), text: "" }]);

      await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("Keep\n"));
    });

    it("leaves a note's properties alone, as they are not its text", async () => {
      const { container, editor } = await renderEditable("---\ntitle: Trip\n---\n\nTrip notes");

      const properties = screen.getByRole("region", { name: "Properties" });
      expect(editor.canReplace(matchOf(properties, "Trip"))).toBe(false);
      expect(editor.canReplace(matchOf(container.querySelector(".ProseMirror")!, "Trip"))).toBe(true);
    });
  });

  it("shows one copy of the document while an editor it replaced is still being torn down", async () => {
    const onReady = vi.fn();
    // StrictMode mounts the editor, tears it down, and mounts it again, as a tab switch replaces one.
    const { container } = render(
      <StrictMode>
        <MarkdownEditor content="# Ipsum" onChange={vi.fn()} onReady={onReady} />
      </StrictMode>,
    );

    let mostShown = 0;
    const observer = new MutationObserver(() => {
      mostShown = Math.max(mostShown, container.querySelectorAll(".ProseMirror").length);
    });
    observer.observe(container, { childList: true, subtree: true });
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    observer.disconnect();

    expect(mostShown).toBe(1);
  });

  describe("front matter", () => {
    const FRONT_MATTER = "---\ntitle: Trip\ntags: [travel, work]\n---\n\n";

    it("keeps front matter out of the text and writes it back unchanged with an edit", async () => {
      const onChange = vi.fn();
      render(<MarkdownEditor content={`${FRONT_MATTER}- [ ] pack`} onChange={onChange} />);
      const task = await screen.findByRole("checkbox", { name: "Mark task as done" });

      expect(screen.queryByRole("separator")).toBeNull();
      expect(screen.queryByRole("heading")).toBeNull();
      await userEvent.click(task);

      await waitFor(() => {
        expect(onChange).toHaveBeenCalledWith(expect.stringContaining("[x] pack"));
      });
      // The text after it is the editor's own Markdown, which may mark the list differently.
      expect(onChange.mock.lastCall?.[0]).toMatch(/^---\ntitle: Trip\ntags: \[travel, work\]\n---\n\n\S/);
    });

    it("shows each key and its values as properties", async () => {
      render(<MarkdownEditor content={`${FRONT_MATTER}Notes`} onChange={vi.fn()} />);

      const properties = await screen.findByRole("region", { name: "Properties" });
      expect(properties).toHaveTextContent("titleTrip");
      expect(properties).toHaveTextContent("tagstravel, work");
    });

    it("shows front matter that isn't flat as written", async () => {
      render(<MarkdownEditor content={"---\nmap:\n  key: value\n---\nNotes"} onChange={vi.fn()} />);

      const properties = await screen.findByRole("region", { name: "Properties" });
      expect(properties.querySelector("pre")?.textContent).toBe("map:\n  key: value");
    });

    it("shows no properties when asked not to", async () => {
      render(<MarkdownEditor content={`${FRONT_MATTER}Notes`} onChange={vi.fn()} showFrontMatter={false} />);

      expect(await screen.findByText("Notes")).toBeVisible();
      expect(screen.queryByRole("region", { name: "Properties" })).toBeNull();
      expect(screen.queryByText("Trip")).toBeNull();
    });
  });

  it("renders each task list item with a design-system checkbox in its checked state", async () => {
    render(<MarkdownEditor content={TASK_LIST_MARKDOWN} onChange={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    });
    const [unchecked, checked] = screen.getAllByRole("checkbox");
    expect(unchecked).toHaveClass("checkbox");
    expect(unchecked).not.toBeChecked();
    expect(checked).toHaveClass("checkbox");
    expect(checked).toBeChecked();
  });

  it("does not render a checkbox for a plain list item", async () => {
    render(<MarkdownEditor content={TASK_LIST_MARKDOWN} onChange={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("c")).toBeVisible();
    });
    expect(screen.getByText("c").closest("li")?.querySelector("input")).toBeNull();
  });

  it("names each task checkbox by the action a click would perform", async () => {
    render(<MarkdownEditor content={TASK_LIST_MARKDOWN} onChange={vi.fn()} />);

    expect(await screen.findByRole("checkbox", { name: "Mark task as done" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Mark task as not done" })).toBeChecked();
  });

  it("reports the checked marker in Markdown when a task checkbox is clicked", async () => {
    const onChange = vi.fn();
    render(<MarkdownEditor content={TASK_LIST_MARKDOWN} onChange={onChange} />);
    const uncheckedTask = await screen.findByRole("checkbox", { name: "Mark task as done" });

    await userEvent.click(uncheckedTask);

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(expect.stringContaining("[x] a"));
    });
    expect(uncheckedTask).toBeChecked();
  });

  it("renders the initial Markdown content as formatted output", async () => {
    render(<MarkdownEditor content={"# Hello Vista\n\n- one\n- two"} onChange={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Hello Vista", level: 1 })).toBeVisible();
    });
    expect(screen.getByText("one")).toBeVisible();
    expect(screen.getByText("two")).toBeVisible();
  });

  it("exposes an accessible, editable text region", async () => {
    render(<MarkdownEditor content="Some notes." onChange={vi.fn()} />);

    const editable = await screen.findByRole("textbox", { name: "Markdown Editor" });
    expect(editable).toHaveAttribute("contenteditable", "true");
  });

  it("shows the new document when remounted with a different key and content", async () => {
    const { rerender } = render(<MarkdownEditor key="file-a" content="# Document A" onChange={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Document A" })).toBeVisible();
    });

    rerender(<MarkdownEditor key="file-b" content="# Document B" onChange={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Document B" })).toBeVisible();
    });
    expect(screen.queryByRole("heading", { name: "Document A" })).not.toBeInTheDocument();
  });

  it("tears down the editor on unmount without throwing", async () => {
    const { unmount } = render(<MarkdownEditor content="# Hello" onChange={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Hello" })).toBeVisible();
    });

    expect(() => unmount()).not.toThrow();
  });
});

describe("MarkdownEditor images", () => {
  const IMAGE_MARKDOWN = "![A cat](img/cat.png)";

  it("shows an image from the loaded file and keeps the Markdown as written", async () => {
    const createObjectURL = vi.fn(() => "blob:cat");
    const revokeObjectURL = vi.fn();
    // jsdom has no object URLs.
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const loadImage = vi.fn().mockResolvedValue(new Blob(["png"], { type: "image/png" }));
    const onChange = vi.fn();
    const { unmount } = render(<MarkdownEditor content={IMAGE_MARKDOWN} onChange={onChange} loadImage={loadImage} />);

    const image = await screen.findByRole("img", { name: "A cat" });
    await waitFor(() => expect(image).toHaveAttribute("src", "blob:cat"));
    expect(loadImage).toHaveBeenCalledWith("img/cat.png");
    expect(onChange).not.toHaveBeenCalled();

    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:cat");
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
  });

  it("shows a web URL as it is", async () => {
    const loadImage = vi.fn().mockResolvedValue("https://example.com/cat.png");
    render(<MarkdownEditor content={IMAGE_MARKDOWN} onChange={vi.fn()} loadImage={loadImage} />);

    const image = await screen.findByRole("img", { name: "A cat" });
    await waitFor(() => expect(image).toHaveAttribute("src", "https://example.com/cat.png"));
  });

  it("shows a placeholder naming an image that cannot be loaded", async () => {
    const loadImage = vi.fn().mockRejectedValue(new Error("File not found"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MarkdownEditor content={IMAGE_MARKDOWN} onChange={vi.fn()} loadImage={loadImage} />);

    expect(await screen.findByRole("img", { name: "Image not shown: A cat" })).toHaveTextContent("A cat");
    vi.restoreAllMocks();
  });
});
