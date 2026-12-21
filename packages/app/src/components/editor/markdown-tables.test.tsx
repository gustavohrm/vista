import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MarkdownEditor } from "./markdown-editor";

const TABLE = "| A | B |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |\n";

async function renderEditor(content = TABLE) {
  const onChange = vi.fn();
  const onReady = vi.fn();
  const user = userEvent.setup();
  const { container } = render(<MarkdownEditor content={content} onChange={onChange} onReady={onReady} />);
  await waitFor(() => expect(onReady).toHaveBeenCalled());
  const editable = container.querySelector<HTMLElement>(".ProseMirror")!;
  return { editable, user, written: () => onChange.mock.lastCall?.[0] as string | undefined };
}

function cell(editable: HTMLElement, text: string): HTMLElement {
  const found = [...editable.querySelectorAll<HTMLElement>("td, th")].find((each) => each.textContent === text);
  if (!found) {
    throw new Error(`No cell shows "${text}"`);
  }
  return found;
}

function hover(editable: HTMLElement, text: string) {
  fireEvent.mouseOver(cell(editable, text).querySelector("p") ?? cell(editable, text));
}

async function openMenu(user: ReturnType<typeof userEvent.setup>, name: "Row Options" | "Column Options") {
  await user.click(screen.getByRole("button", { name }));
  return screen.findByRole("menu", { name });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a table's handles", () => {
  it("show for the cell the pointer is over, and insert a row below it", async () => {
    const { editable, user, written } = await renderEditor();
    expect(screen.queryByRole("button", { name: "Row Options" })).not.toBeInTheDocument();

    hover(editable, "1");
    const menu = await openMenu(user, "Row Options");
    await user.click(within(menu).getByRole("menuitem", { name: "Insert Row Below" }));

    await waitFor(() => expect(written()).toBe("| A | B |\n| - | - |\n| 1 | 2 |\n|   |   |\n| 3 | 4 |\n"));
  });

  it("move a row down and delete one", async () => {
    const { editable, user, written } = await renderEditor();

    hover(editable, "1");
    await user.click(within(await openMenu(user, "Row Options")).getByRole("menuitem", { name: "Move Down" }));
    await waitFor(() => expect(written()).toBe("| A | B |\n| - | - |\n| 3 | 4 |\n| 1 | 2 |\n"));

    hover(editable, "3");
    await user.click(within(await openMenu(user, "Row Options")).getByRole("menuitem", { name: "Delete Row" }));
    await waitFor(() => expect(written()).toBe("| A | B |\n| - | - |\n| 1 | 2 |\n"));
  });

  it("never move or delete the header row, or put a row above it", async () => {
    const { editable, user } = await renderEditor();

    hover(editable, "A");
    const menu = await openMenu(user, "Row Options");

    for (const name of ["Insert Row Above", "Move Up", "Move Down", "Delete Row"]) {
      expect(within(menu).getByRole("menuitem", { name })).toHaveAttribute("aria-disabled", "true");
    }
    expect(within(menu).getByRole("menuitem", { name: "Insert Row Below" })).not.toHaveAttribute("aria-disabled");
  });

  it("align a column, in every cell and in the delimiter row", async () => {
    const { editable, user, written } = await renderEditor();

    hover(editable, "2");
    const menu = await openMenu(user, "Column Options");
    await user.click(within(menu).getByRole("menuitemcheckbox", { name: "Align Center" }));

    await waitFor(() => expect(written()?.split("\n")[1]).toBe("| - | :-: |"));
    for (const text of ["B", "2", "4"]) {
      expect(cell(editable, text)).toHaveStyle({ textAlign: "center" });
    }
    hover(editable, "2");
    expect(
      within(await openMenu(user, "Column Options")).getByRole("menuitemcheckbox", { name: "Align Center" }),
    ).toBeChecked();
  });

  it("insert, move, and delete a column", async () => {
    const { editable, user, written } = await renderEditor();

    hover(editable, "1");
    await user.click(within(await openMenu(user, "Column Options")).getByRole("menuitem", { name: "Move Right" }));
    await waitFor(() => expect(written()).toBe("| B | A |\n| - | - |\n| 2 | 1 |\n| 4 | 3 |\n"));

    hover(editable, "1");
    await user.click(
      within(await openMenu(user, "Column Options")).getByRole("menuitem", { name: "Insert Column Left" }),
    );
    await waitFor(() => expect(written()).toBe("| B |   | A |\n| - | - | - |\n| 2 |   | 1 |\n| 4 |   | 3 |\n"));

    hover(editable, "B");
    await user.click(within(await openMenu(user, "Column Options")).getByRole("menuitem", { name: "Delete Column" }));
    await waitFor(() => expect(written()).toBe("|   | A |\n| - | - |\n|   | 1 |\n|   | 3 |\n"));
  });

  it("add a column with the + at the right edge and a row with the one below", async () => {
    const { editable, user, written } = await renderEditor("| A |\n| - |\n| 1 |\n");

    hover(editable, "1");
    await user.click(screen.getByRole("button", { name: "Add Column" }));
    await waitFor(() => expect(written()).toBe("| A |   |\n| - | - |\n| 1 |   |\n"));

    hover(editable, "1");
    await user.click(screen.getByRole("button", { name: "Add Row" }));
    await waitFor(() => expect(written()).toBe("| A |   |\n| - | - |\n| 1 |   |\n|   |   |\n"));
  });

  it("show for the cell the cursor is in, without the pointer", async () => {
    const { editable } = await renderEditor();
    const text = cell(editable, "4").querySelector("p")!.firstChild!;

    act(() => {
      editable.focus();
      const range = document.createRange();
      range.setStart(text, 1);
      range.collapse(true);
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
    });

    expect(await screen.findByRole("button", { name: "Row Options" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Column Options" })).toBeInTheDocument();
  });

  it("move a row dragged by its handle to where it is let go", async () => {
    const { editable, written } = await renderEditor();
    // Each row is 20 pixels high, from the top of the window.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const row = this.closest("tr");
      const index = row ? [...row.parentElement!.children].indexOf(row) : 0;
      const top = this instanceof HTMLTableElement ? 0 : index * 20;
      const height = this instanceof HTMLTableElement ? 60 : 20;
      return DOMRect.fromRect({ x: 0, y: top, width: 100, height });
    });

    hover(editable, "1");
    const handle = screen.getByRole("button", { name: "Row Options" });
    fireEvent.pointerDown(handle, { button: 0, clientX: 0, clientY: 30 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 55 });
    fireEvent.pointerUp(window, { clientX: 0, clientY: 55 });
    fireEvent.click(handle);

    await waitFor(() => expect(written()).toBe("| A | B |\n| - | - |\n| 3 | 4 |\n| 1 | 2 |\n"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
