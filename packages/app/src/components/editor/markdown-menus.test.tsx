import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { MarkdownEditor } from "./markdown-editor";
import { findRichTextEditor } from "./markdown-menus/registry";

async function renderEditor(content: string, props: Partial<ComponentProps<typeof MarkdownEditor>> = {}) {
  const onChange = vi.fn();
  const onReady = vi.fn();
  const user = userEvent.setup();
  const { container } = render(<MarkdownEditor content={content} onChange={onChange} onReady={onReady} {...props} />);
  await waitFor(() => expect(onReady).toHaveBeenCalled());
  const editable = container.querySelector<HTMLElement>(".ProseMirror")!;
  return { container, editable, onChange, user, written: () => onChange.mock.lastCall?.[0] as string | undefined };
}

function textNodeWith(root: Element, text: string): { node: Text; at: number } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.textContent?.indexOf(text) ?? -1;
    if (at >= 0) {
      return { node: node as Text, at };
    }
  }
  throw new Error(`"${text}" is not shown`);
}

/** Selects `text` in the editor, or puts the cursor `offset` characters into it with `collapse`, as a click would. */
function select(editable: HTMLElement, text: string, collapse?: { offset: number }) {
  const { node, at } = textNodeWith(editable, text);
  const range = document.createRange();
  range.setStart(node, at + (collapse?.offset ?? 0));
  range.setEnd(node, collapse ? at + collapse.offset : at + text.length);
  act(() => {
    editable.focus();
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
}

function placeCursor(editable: HTMLElement, text: string, offset = text.length) {
  select(editable, text, { offset });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the rich view's menus", () => {
  describe("typing /", () => {
    it("opens the insert menu with every block, filtered by the text typed after it", async () => {
      const { editable, user, written } = await renderEditor("Intro");
      placeCursor(editable, "Intro");

      await user.keyboard("{Enter}/");

      const menu = await screen.findByRole("listbox", { name: "Insert Block" });
      expect(within(menu).getAllByRole("option")).toHaveLength(16);
      expect(editable).toHaveAttribute("aria-controls", menu.id);

      await user.keyboard("head");
      const options = within(menu).getAllByRole("option");
      expect(options.map((option) => option.textContent)).toEqual([
        expect.stringContaining("Heading 1"),
        expect.stringContaining("Heading 2"),
        expect.stringContaining("Heading 3"),
      ]);
      expect(options[0]).toHaveAttribute("aria-selected", "true");

      await user.keyboard("{ArrowDown}{Enter}Plan");

      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      await waitFor(() => expect(written()).toBe("Intro\n\n## Plan\n"));
    });

    it("chooses an item clicked, keeping the cursor in the editor", async () => {
      const { editable, user, written } = await renderEditor("Intro");
      placeCursor(editable, "Intro");
      await user.keyboard("{Enter}/");

      await user.click(await screen.findByRole("option", { name: /Quote/ }));
      await user.keyboard("Said");

      await waitFor(() => expect(written()).toBe("Intro\n\n> Said\n"));
    });

    it("closes on Escape and leaves the / as typed", async () => {
      const { editable, user, written } = await renderEditor("Intro");
      placeCursor(editable, "Intro");

      await user.keyboard(" /");
      await screen.findByRole("listbox", { name: "Insert Block" });
      await user.keyboard("{Escape}");

      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      await waitFor(() => expect(written()).toBe("Intro /\n"));
    });

    it("closes on a space when nothing matched, leaving the text", async () => {
      const { editable, user, written } = await renderEditor("Intro");
      placeCursor(editable, "Intro");

      await user.keyboard(" /or ");

      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      await waitFor(() => expect(written()).toBe("Intro /or \n"));
    });

    it("stays text inside a word", async () => {
      const { editable, user } = await renderEditor("either");
      placeCursor(editable, "either");

      await user.keyboard("/");

      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    });
  });

  describe("the + beside a block", () => {
    it("opens the insert menu with each block's icon and Markdown shortcut, and adds the one chosen below", async () => {
      const { editable, user, written } = await renderEditor("Intro\n\nEnd");

      fireEvent.mouseOver(textNodeWith(editable, "Intro").node.parentElement!);
      await user.click(screen.getByRole("button", { name: "Add Block" }));

      const menu = screen.getByRole("menu", { name: "Insert Block" });
      expect(within(menu).getAllByRole("menuitem")).toHaveLength(16);
      expect(within(menu).getByRole("menuitem", { name: "Heading 1" })).toHaveTextContent("#");
      await user.click(within(menu).getByRole("menuitem", { name: "Heading 2" }));
      await user.keyboard("Middle");

      await waitFor(() => expect(written()).toBe("Intro\n\n## Middle\n\nEnd\n"));
    });

    it("shows beside the empty line the cursor is on", async () => {
      const { editable, user } = await renderEditor("Intro");
      placeCursor(editable, "Intro");
      expect(screen.queryByRole("button", { name: "Add Block" })).not.toBeInTheDocument();

      await user.keyboard("{Enter}");

      expect(await screen.findByRole("button", { name: "Add Block" })).toBeInTheDocument();
    });

    it("asks for an image's path, and writes it on Enter", async () => {
      const { editable, user, written } = await renderEditor("Intro");

      fireEvent.mouseOver(textNodeWith(editable, "Intro").node.parentElement!);
      await user.click(screen.getByRole("button", { name: "Add Block" }));
      await user.click(screen.getByRole("menuitem", { name: "Image" }));
      const field = screen.getByRole("textbox", { name: "Image Path" });
      expect(field).toHaveFocus();
      await user.type(field, "pics/cat.png{Enter}");

      await waitFor(() => expect(written()).toBe("Intro\n\n![](pics/cat.png)\n"));
    });
  });

  describe("the block handle", () => {
    async function openBlockMenu(content: string, text: string) {
      const rendered = await renderEditor(content);
      fireEvent.mouseOver(textNodeWith(rendered.editable, text).node.parentElement!);
      await rendered.user.click(screen.getByRole("button", { name: "Block Options" }));
      return { ...rendered, menu: screen.getByRole("menu", { name: "Block Options" }) };
    }

    it("offers Turn Into, Duplicate, Move Up, Move Down, and Delete, greying out a move that can't happen", async () => {
      const { menu } = await openBlockMenu("First\n\nSecond", "First");

      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual([
        expect.stringContaining("Turn Into"),
        expect.stringContaining("Duplicate"),
        expect.stringContaining("Move Up"),
        expect.stringContaining("Move Down"),
        expect.stringContaining("Delete"),
      ]);
      expect(within(menu).getByRole("menuitem", { name: /Move Up/ })).toHaveAttribute("aria-disabled", "true");
    });

    it("duplicates, moves, and deletes the block", async () => {
      const first = await openBlockMenu("First\n\nSecond", "First");
      await first.user.click(within(first.menu).getByRole("menuitem", { name: /Move Down/ }));
      await waitFor(() => expect(first.written()).toBe("Second\n\nFirst\n"));

      fireEvent.mouseOver(textNodeWith(first.editable, "Second").node.parentElement!);
      await first.user.click(screen.getByRole("button", { name: "Block Options" }));
      await first.user.click(screen.getByRole("menuitem", { name: /Duplicate/ }));
      await waitFor(() => expect(first.written()).toBe("Second\n\nSecond\n\nFirst\n"));

      fireEvent.mouseOver(textNodeWith(first.editable, "First").node.parentElement!);
      await first.user.click(screen.getByRole("button", { name: "Block Options" }));
      await first.user.click(screen.getByRole("menuitem", { name: /Delete/ }));
      await waitFor(() => expect(first.written()).toBe("Second\n\nSecond\n"));
    });

    it("turns the block into another text block, marking what it is", async () => {
      const { menu, user, written } = await openBlockMenu("First\n\nSecond", "Second");

      await user.click(within(menu).getByRole("menuitem", { name: /Turn Into/ }));
      const kinds = screen.getByRole("menu", { name: "Turn Into" });
      expect(within(kinds).getByRole("menuitemradio", { name: "Text" })).toBeChecked();
      await user.click(within(kinds).getByRole("menuitemradio", { name: "Heading 3" }));

      await waitFor(() => expect(written()).toBe("First\n\n### Second\n"));
    });

    it("moves the block the cursor is in with Alt+Shift+Up and Alt+Shift+Down", async () => {
      const { editable, user, written } = await renderEditor("First\n\nSecond\n\nThird");
      placeCursor(editable, "Third");

      await user.keyboard("{Alt>}{Shift>}{ArrowUp}{/Shift}{/Alt}");

      await waitFor(() => expect(written()).toBe("First\n\nThird\n\nSecond\n"));
    });
  });

  describe("the format bar", () => {
    it("shows above a selection and formats it", async () => {
      const { editable, user, written } = await renderEditor("Hello world");
      select(editable, "world");

      const bar = await screen.findByRole("toolbar", { name: "Formatting" });
      expect(
        within(bar)
          .getAllByRole("button")
          .map((button) => button.getAttribute("aria-label")),
      ).toEqual(["Bold", "Italic", "Strikethrough", "Inline Code", "Inline Math", "Link"]);
      expect(within(bar).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-keyshortcuts", "Control+B");
      await user.click(within(bar).getByRole("button", { name: "Bold" }));

      await waitFor(() => expect(written()).toBe("Hello **world**\n"));
      expect(within(bar).getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    });

    it("hides on Escape and while the selection is being dragged", async () => {
      const { editable, user } = await renderEditor("Hello world");
      // The editor finds where a press lands from the layout, which the test document has none of.
      document.elementFromPoint = () => null;
      fireEvent.mouseDown(editable);
      select(editable, "world");
      expect(screen.queryByRole("toolbar", { name: "Formatting" })).not.toBeInTheDocument();
      fireEvent.mouseUp(window);
      expect(await screen.findByRole("toolbar", { name: "Formatting" })).toBeInTheDocument();

      await user.keyboard("{Escape}");

      expect(screen.queryByRole("toolbar", { name: "Formatting" })).not.toBeInTheDocument();
    });

    it("hides with no selection", async () => {
      const { editable } = await renderEditor("Hello world");
      placeCursor(editable, "Hello");

      expect(screen.queryByRole("toolbar", { name: "Formatting" })).not.toBeInTheDocument();
    });
  });

  describe("links", () => {
    it("shows a link's destination with Open, Edit, and Remove Link when the cursor is in it", async () => {
      const onOpenLink = vi.fn();
      const { editable, user, written } = await renderEditor("See [Vista](https://example.com/docs) now", {
        onOpenLink,
      });
      placeCursor(editable, "Vista", 2);

      const popover = await screen.findByRole("dialog", { name: "Link" });
      expect(popover).toHaveTextContent("https://example.com/docs");
      await user.click(within(popover).getByRole("button", { name: "Open" }));
      expect(onOpenLink).toHaveBeenCalledWith("https://example.com/docs");

      await user.click(within(popover).getByRole("button", { name: "Remove Link" }));
      await waitFor(() => expect(written()).toBe("See Vista now\n"));
      expect(screen.queryByRole("dialog", { name: "Link" })).not.toBeInTheDocument();
    });

    it("offers no Open for a link it can't open", async () => {
      const { editable } = await renderEditor("A [file](file:///etc/hosts) link", { onOpenLink: vi.fn() });
      placeCursor(editable, "file", 1);

      const popover = await screen.findByRole("dialog", { name: "Link" });
      expect(within(popover).queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
      expect(within(popover).getByRole("button", { name: "Edit" })).toBeInTheDocument();
    });

    it("edits the text and destination in two fields: Enter applies, Escape cancels", async () => {
      const { editable, user, written } = await renderEditor("See [Vista](https://example.com) now");
      placeCursor(editable, "Vista", 1);
      await user.click(
        within(await screen.findByRole("dialog", { name: "Link" })).getByRole("button", { name: "Edit" }),
      );

      const text = screen.getByRole("textbox", { name: "Text" });
      const destination = screen.getByRole("textbox", { name: "Destination" });
      expect(text).toHaveValue("Vista");
      expect(destination).toHaveValue("https://example.com");
      await user.clear(destination);
      await user.type(destination, "https://vista.app{Escape}");
      expect(screen.queryByRole("textbox", { name: "Destination" })).not.toBeInTheDocument();
      expect(written()).toBeUndefined();

      placeCursor(editable, "Vista", 1);
      await user.click(
        within(await screen.findByRole("dialog", { name: "Link" })).getByRole("button", { name: "Edit" }),
      );
      await user.clear(screen.getByRole("textbox", { name: "Text" }));
      await user.type(screen.getByRole("textbox", { name: "Text" }), "the app");
      await user.clear(screen.getByRole("textbox", { name: "Destination" }));
      await user.type(screen.getByRole("textbox", { name: "Destination" }), "https://vista.app{Enter}");

      await waitFor(() => expect(written()).toBe("See [the app](https://vista.app) now\n"));
    });

    it("links a selection from Ctrl+K", async () => {
      const { editable, user, written } = await renderEditor("Hello world");
      select(editable, "world");

      await user.keyboard("{Control>}k{/Control}");
      expect(screen.getByRole("textbox", { name: "Text" })).toHaveValue("world");
      expect(screen.getByRole("textbox", { name: "Destination" })).toHaveFocus();
      await user.keyboard("https://example.com{Enter}");

      await waitFor(() => expect(written()).toBe("Hello [world](https://example.com)\n"));
    });

    it("links a selection to a URL pasted over it", async () => {
      const { editable, written } = await renderEditor("Hello world");
      select(editable, "world");

      fireEvent.paste(editable, {
        clipboardData: {
          getData: (type: string) => (type === "text/plain" ? "https://example.com" : ""),
          types: ["text/plain"],
        },
      });

      await waitFor(() => expect(written()).toBe("Hello [world](https://example.com)\n"));
    });

    it("opens a link on Ctrl+click", async () => {
      const onOpenLink = vi.fn();
      const { editable } = await renderEditor("See [Vista](https://example.com) now", { onOpenLink });

      fireEvent.click(textNodeWith(editable, "Vista").node.parentElement!, { ctrlKey: true });

      expect(onOpenLink).toHaveBeenCalledWith("https://example.com");
    });

    it("scrolls to the heading a link to this note names", async () => {
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      const { editable, user } = await renderEditor("# Start\n\nGo to [the end](#the-end).\n\n## The End\n\nDone");
      placeCursor(editable, "the end", 1);

      await user.click(
        within(await screen.findByRole("dialog", { name: "Link" })).getByRole("button", { name: "Open" }),
      );

      expect(scrollIntoView.mock.contexts.at(-1)).toHaveTextContent("The End");
    });
  });

  describe("an image's popover", () => {
    async function clickImage(content: string) {
      const rendered = await renderEditor(content);
      const image = await screen.findByRole("img", { name: /cat/ });
      act(() => rendered.editable.focus());
      await rendered.user.click(image);
      return { ...rendered, popover: await screen.findByRole("dialog", { name: "Image" }) };
    }

    it("shows the image's path and alt text when it is clicked, each edited in place", async () => {
      const { popover, user, written } = await clickImage("Look: ![A cat](cat.png)");

      const path = within(popover).getByRole("textbox", { name: "Image Path" });
      const alt = within(popover).getByRole("textbox", { name: "Alt Text" });
      expect(path).toHaveValue("cat.png");
      expect(alt).toHaveValue("A cat");
      await user.clear(alt);
      await user.type(alt, "A sleeping cat{Enter}");
      await waitFor(() => expect(written()).toBe("Look: ![A sleeping cat](cat.png)\n"));

      await user.clear(path);
      await user.type(path, "pics/cat.png");
      await user.tab();
      await waitFor(() => expect(written()).toBe("Look: ![A sleeping cat](pics/cat.png)\n"));
    });

    it("leaves the image as it was on Escape", async () => {
      const { popover, user, written } = await clickImage("Look: ![A cat](cat.png)");

      await user.type(within(popover).getByRole("textbox", { name: "Alt Text" }), " dog{Escape}");

      expect(screen.queryByRole("dialog", { name: "Image" })).not.toBeInTheDocument();
      expect(written()).toBeUndefined();
    });

    it("removes the image with Remove Image", async () => {
      const { popover, user, written } = await clickImage("Look: ![A cat](cat.png) here");

      await user.click(within(popover).getByRole("button", { name: "Remove Image" }));

      await waitFor(() => expect(written()).toBe("Look:  here\n"));
      expect(screen.queryByRole("dialog", { name: "Image" })).not.toBeInTheDocument();
    });

    it("takes away an image added from the insert menu when it is left without a path", async () => {
      const { editable, user, written } = await renderEditor("Intro");
      fireEvent.mouseOver(textNodeWith(editable, "Intro").node.parentElement!);
      await user.click(screen.getByRole("button", { name: "Add Block" }));
      await user.click(screen.getByRole("menuitem", { name: "Image" }));
      const popover = screen.getByRole("dialog", { name: "Image" });
      expect(within(popover).getByRole("textbox", { name: "Image Path" })).toHaveFocus();

      await user.keyboard("{Escape}");

      await waitFor(() => expect(written()).toBe("Intro\n"));
    });
  });

  describe("the outline", () => {
    /** Makes the note's view report the given heights, as a laid-out page would. */
    function viewHeights(content: number, view: number) {
      const scrollHeight = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (
        this: HTMLElement,
      ) {
        return this.classList.contains("markdown-editor") ? content : 0;
      });
      const clientHeight = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (
        this: HTMLElement,
      ) {
        return this.classList.contains("markdown-editor") ? view : 0;
      });
      onTestFinished(() => {
        scrollHeight.mockRestore();
        clientHeight.mockRestore();
      });
    }

    it("lists a note's headings, indented by level, and scrolls to the one clicked", async () => {
      viewHeights(2000, 600);
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      const { user } = await renderEditor("# Plan\n\nText\n\n## Steps\n\nMore");

      const outline = screen.getByRole("navigation", { name: "Outline" });
      const entries = within(outline).getAllByRole("button");
      expect(entries.map((entry) => entry.textContent)).toEqual(["Plan", "Steps"]);
      expect(entries[1]).toHaveAttribute("data-level", "2");
      await user.click(entries[1]!);

      expect(scrollIntoView.mock.contexts.at(-1)).toHaveTextContent("Steps");
    });

    it("is absent with fewer than two headings", async () => {
      viewHeights(2000, 600);
      await renderEditor("# Plan\n\nText");

      expect(screen.queryByRole("navigation", { name: "Outline" })).not.toBeInTheDocument();
    });

    it("is absent from a note that fits in its view, which has nowhere to go", async () => {
      viewHeights(400, 600);
      await renderEditor("# Plan\n\nText\n\n## Steps\n\nMore");

      expect(screen.queryByRole("navigation", { name: "Outline" })).not.toBeInTheDocument();
    });
  });

  it("runs a Format command from outside the editor where its cursor is", async () => {
    const { editable, written } = await renderEditor("First\n\nSecond");
    placeCursor(editable, "Second");

    act(() => findRichTextEditor(editable)?.runFormat("heading2"));

    await waitFor(() => expect(written()).toBe("First\n\n## Second\n"));
  });
});
