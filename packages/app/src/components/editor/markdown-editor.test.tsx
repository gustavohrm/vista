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
      const { container, editor } = await renderEditable("---\nmap:\n  title: Trip\n---\n\nTrip notes");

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

    async function renderNote(content: string, props: { onEditRaw?: () => void } = {}) {
      const onChange = vi.fn();
      const onReady = vi.fn();
      render(<MarkdownEditor content={content} onChange={onChange} onReady={onReady} {...props} />);
      await waitFor(() => expect(onReady).toHaveBeenCalled());
      return { onChange };
    }

    it("shows each field as a property and its value as written", async () => {
      await renderNote(`---\ntitle: "Trip: day one"\ntags: [travel, work]\n---\n\nNotes`);

      const properties = screen.getByRole("region", { name: "Properties" });
      expect(properties.querySelector("table")).not.toBeNull();
      expect(screen.getByRole("columnheader", { name: "Property" })).toBeVisible();
      expect(screen.getByRole("columnheader", { name: "Value" })).toBeVisible();
      expect(screen.getByRole("textbox", { name: "Name of title" })).toHaveValue("title");
      expect(screen.getByRole("textbox", { name: "Value of title" })).toHaveValue('"Trip: day one"');
      expect(screen.getByRole("textbox", { name: "Value of tags" })).toHaveValue("[travel, work]");
    });

    it("rewrites only the edited value's line, leaving the rest of the note as it was", async () => {
      const body = "Some *notes*\n\n+ a list   \n";
      const { onChange } = await renderNote(`---\n# kept\ntitle:  Trip\ntags: [travel, work]\n---\n\n${body}`);
      const title = screen.getByRole("textbox", { name: "Value of title" });

      await userEvent.clear(title);
      await userEvent.type(title, "Hike{Enter}");

      expect(onChange).toHaveBeenLastCalledWith(`---\n# kept\ntitle:  Hike\ntags: [travel, work]\n---\n\n${body}`);
      expect(title).toHaveFocus();
    });

    it("writes a value to the note as it is typed", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}Notes`);

      await userEvent.type(screen.getByRole("textbox", { name: "Value of title" }), "s");

      expect(onChange).toHaveBeenLastCalledWith("---\ntitle: Trips\ntags: [travel, work]\n---\n\nNotes");
    });

    it("keeps a space being typed in the field while the note gets the value without it", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}Notes`);
      const title = screen.getByRole("textbox", { name: "Value of title" });

      await userEvent.type(title, " ");
      expect(title).toHaveValue("Trip ");
      await userEvent.type(title, "to");

      expect(title).toHaveValue("Trip to");
      expect(onChange).toHaveBeenLastCalledWith("---\ntitle: Trip to\ntags: [travel, work]\n---\n\nNotes");
    });

    it("puts a field and the note back as they were on Escape", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}Notes`);
      const title = screen.getByRole("textbox", { name: "Value of title" });

      await userEvent.type(title, "xyz{Escape}");
      await userEvent.tab();

      expect(title).toHaveValue("Trip");
      expect(onChange).toHaveBeenLastCalledWith(`${FRONT_MATTER}Notes`);
    });

    it("keeps a field of several lines, and its focus, while its value is cleared to be retyped", async () => {
      const { onChange } = await renderNote("---\ntags:\n  - a\n  - b\n---\n\nNotes");
      const tags = screen.getByRole("textbox", { name: "Value of tags" });

      await userEvent.clear(tags);
      expect(tags).toBeInTheDocument();
      expect(tags).toHaveFocus();
      await userEvent.keyboard("  - c");

      expect(tags).toHaveValue("  - c");
      expect(onChange).toHaveBeenLastCalledWith("---\ntags:\n  - c\n---\n\nNotes");
    });

    it("writes a value that would make the front matter unreadable only once its field loses focus", async () => {
      const { onChange } = await renderNote("---\ntags:\n  - a\n---\n\nNotes");
      const tags = screen.getByRole("textbox", { name: "Value of tags" });

      await userEvent.type(tags, "{Enter}---");
      expect(tags).toHaveFocus();
      expect(onChange).not.toHaveBeenCalledWith("---\ntags:\n  - a\n---\n---\n\nNotes");
      await userEvent.tab();

      expect(onChange).toHaveBeenLastCalledWith("---\ntags:\n  - a\n---\n---\n\nNotes");
    });

    it("edits a value of several lines in a field that grows", async () => {
      const { onChange } = await renderNote("---\r\ntags:\r\n  - a\r\n  - b\r\n---\r\n\r\nNotes\r\n");
      const tags = screen.getByRole("textbox", { name: "Value of tags" });

      expect(tags.tagName).toBe("TEXTAREA");
      expect(tags).toHaveValue("  - a\n  - b");
      expect(tags).toHaveAttribute("rows", "2");
      await userEvent.type(tags, "{Enter}  - c");
      expect(tags).toHaveAttribute("rows", "3");

      expect(onChange).toHaveBeenLastCalledWith("---\r\ntags:\r\n  - a\r\n  - b\r\n  - c\r\n---\r\n\r\nNotes\r\n");
    });

    it("renames a property on its own line", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}Notes`);
      const key = screen.getByRole("textbox", { name: "Name of title" });

      await userEvent.clear(key);
      await userEvent.type(key, "name{Enter}");

      expect(onChange).toHaveBeenLastCalledWith("---\nname: Trip\ntags: [travel, work]\n---\n\nNotes");
      expect(screen.getByRole("textbox", { name: "Name of name" })).toHaveFocus();
    });

    it("refuses a name that is already a property, with a hint under the field", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}Notes`);
      const key = screen.getByRole("textbox", { name: "Name of title" });

      await userEvent.clear(key);
      await userEvent.type(key, " tags {Enter}");

      expect(onChange).not.toHaveBeenCalled();
      expect(key).toHaveAttribute("aria-invalid", "true");
      expect(key).toHaveAccessibleDescription('"tags" is already a property.');
      await userEvent.keyboard("{Escape}");
      expect(key).toHaveValue("title");
      expect(key).toHaveAttribute("aria-invalid", "false");
    });

    it("refuses an empty name and one with a colon", async () => {
      await renderNote(`${FRONT_MATTER}Notes`);
      const key = screen.getByRole("textbox", { name: "Name of title" });

      await userEvent.clear(key);
      await userEvent.keyboard("{Enter}");
      expect(key).toHaveAccessibleDescription("A property needs a name.");
      await userEvent.type(key, "a:b{Enter}");
      expect(key).toHaveAccessibleDescription("A property's name can't hold a colon.");
    });

    it("adds a property at the end of the block and moves to its value", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}Notes`);

      await userEvent.type(screen.getByRole("textbox", { name: "Add Property" }), "status{Enter}");

      expect(onChange).toHaveBeenLastCalledWith("---\ntitle: Trip\ntags: [travel, work]\nstatus:\n---\n\nNotes");
      expect(screen.getByRole("textbox", { name: "Value of status" })).toHaveFocus();
      expect(screen.getByRole("textbox", { name: "Add Property" })).toHaveValue("");
    });

    it("removes a property, and the whole block with the last one", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}Notes`);

      await userEvent.click(screen.getByRole("button", { name: "Remove tags" }));
      expect(onChange).toHaveBeenLastCalledWith("---\ntitle: Trip\n---\n\nNotes");
      await userEvent.click(screen.getByRole("button", { name: "Remove title" }));

      expect(onChange).toHaveBeenLastCalledWith("Notes");
      expect(screen.queryByRole("region", { name: "Properties" })).toBeNull();
    });

    it("keeps an edited property when the text is edited afterwards", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}- [ ] pack`);
      const title = screen.getByRole("textbox", { name: "Value of title" });

      await userEvent.clear(title);
      await userEvent.type(title, "Hike{Enter}");
      await userEvent.click(screen.getByRole("checkbox", { name: "Mark task as done" }));

      await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining("[x] pack")));
      expect(onChange.mock.lastCall?.[0]).toMatch(/^---\ntitle: Hike\ntags: \[travel, work\]\n---\n\n\S/);
    });

    it("shows a value that makes the block unreadable as written, once saved", async () => {
      const { onChange } = await renderNote(`${FRONT_MATTER}Notes`);
      const tags = screen.getByRole("textbox", { name: "Value of tags" });

      await userEvent.clear(tags);
      await userEvent.type(tags, "[[open{Enter}");

      expect(onChange).toHaveBeenLastCalledWith("---\ntitle: Trip\ntags: [open\n---\n\nNotes");
      const properties = screen.getByRole("region", { name: "Properties" });
      expect(properties.querySelector("pre")?.textContent).toBe("title: Trip\ntags: [open");
    });

    it("shows front matter that isn't flat as written, with a way to edit it in the raw view", async () => {
      const onEditRaw = vi.fn();
      await renderNote("---\nmap:\n  key: value\n---\nNotes", { onEditRaw });

      const properties = screen.getByRole("region", { name: "Properties" });
      expect(properties.querySelector("pre")?.textContent).toBe("map:\n  key: value");
      expect(screen.queryByRole("textbox", { name: /^Value of/ })).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Edit in Raw" }));
      expect(onEditRaw).toHaveBeenCalledTimes(1);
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
