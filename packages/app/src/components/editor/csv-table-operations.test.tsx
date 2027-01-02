import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { runTableAction } from "../../commands/table";
import { TABLES_STORAGE_KEY } from "../../domain/table";
import { createTableStore, type TableStore } from "../../state/tables";
import { CsvTableEditor, type TableStatus } from "./csv-table-editor";
import type { FindTarget } from "./find-target";

const LITERAL = { caseSensitive: false, wholeWord: false, regexp: false };

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

/** Renders the table as the editor pane does: its edits become the content it is given next. */
function Table(props: {
  initial: string;
  onChange?: (content: string) => void;
  store?: TableStore;
  onStatusChange?: (status: TableStatus | null) => void;
}) {
  const [content, setContent] = useState(props.initial);
  return (
    <CsvTableEditor
      content={content}
      onChange={(next) => {
        setContent(next);
        props.onChange?.(next);
      }}
      store={props.store}
      storeKey="folder/data.csv"
      onStatusChange={props.onStatusChange}
    />
  );
}

function setup(initial: string, options: { store?: TableStore } = {}) {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const onStatusChange = vi.fn();
  const view = render(
    <Table initial={initial} onChange={onChange} store={options.store} onStatusChange={onStatusChange} />,
  );
  const lastStatus = (): TableStatus | null => onStatusChange.mock.lastCall?.[0] ?? null;
  return { user, onChange, lastStatus, ...view };
}

const grid = () => screen.getByRole("grid");
const cell = (name: string) => screen.getByRole("gridcell", { name });
const header = (name: string) => screen.getByRole("columnheader", { name });
const menu = () => screen.getByRole("menu");
const menuItems = () =>
  [...menu().querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')].map(
    (item) => item.textContent,
  );
const rowNumber = (row: number) => screen.getByRole("button", { name: `Move row ${row}` });

async function openColumnMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole("button", { name: `Actions for ${name}` }));
}

describe("CsvTableEditor column menu", () => {
  it("lists the column's actions, and inserts a column on each side", async () => {
    const { user, onChange } = setup("Name,Age\nAda,36");

    await openColumnMenu(user, "Age");
    expect(menuItems()).toEqual([
      "Insert Column Left",
      "Insert Column Right",
      "Sort A to Z",
      "Sort Z to A",
      "Filter…",
      "Delete Column",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Insert Column Left" }));
    expect(onChange).toHaveBeenLastCalledWith("Name,,Age\nAda,,36");

    await openColumnMenu(user, "Name");
    await user.click(screen.getByRole("menuitem", { name: "Insert Column Right" }));
    expect(onChange).toHaveBeenLastCalledWith("Name,,,Age\nAda,,,36");
  });

  it("sorts the rows below the header, numbers as numbers and empty cells last, as one step undo takes back", async () => {
    const { user, onChange } = setup("Name,Age\nbob,10\n,9\nAda,2\ncarl,");

    await openColumnMenu(user, "Name");
    await user.click(screen.getByRole("menuitem", { name: "Sort A to Z" }));
    expect(onChange).toHaveBeenLastCalledWith("Name,Age\nAda,2\nbob,10\ncarl,\n,9");

    await openColumnMenu(user, "Age");
    await user.click(screen.getByRole("menuitem", { name: "Sort Z to A" }));
    expect(onChange).toHaveBeenLastCalledWith("Name,Age\nbob,10\n,9\nAda,2\ncarl,");

    await user.keyboard("{Control>}z{/Control}");
    expect(onChange).toHaveBeenLastCalledWith("Name,Age\nAda,2\nbob,10\ncarl,\n,9");
  });

  it("acts on every selected column, saying how many, and never deletes them all", async () => {
    const { user, onChange } = setup("A,B,C\n1,2,3");

    await user.click(header("A"));
    await user.keyboard("{Shift>}");
    await user.click(header("B"));
    await user.keyboard("{/Shift}");
    await openColumnMenu(user, "B");
    expect(menuItems()).toContain("Insert 2 Columns Left");
    await user.click(screen.getByRole("menuitem", { name: "Delete 2 Columns" }));
    expect(onChange).toHaveBeenLastCalledWith("C\n3");

    await openColumnMenu(user, "C");
    expect(screen.getByRole("menuitem", { name: "Delete Column" })).toHaveAttribute("aria-disabled", "true");
  });
});

describe("CsvTableEditor row menu", () => {
  it("opens on a click on the row's number, and inserts and deletes rows", async () => {
    const { user, onChange } = setup("Name\nAda\nBob");

    await user.click(rowNumber(1));
    expect(menuItems()).toEqual(["Insert Row Above", "Insert Row Below", "Delete Row"]);
    await user.click(screen.getByRole("menuitem", { name: "Insert Row Above" }));
    expect(onChange).toHaveBeenLastCalledWith("Name\n\nAda\nBob");

    await user.click(rowNumber(3));
    await user.click(screen.getByRole("menuitem", { name: "Delete Row" }));
    expect(onChange).toHaveBeenLastCalledWith("Name\n\nAda");
  });

  it("acts on every selected row, which a click on one of their numbers keeps", async () => {
    const { user, onChange } = setup("Name\nAda\nBob\nCy");

    await user.click(rowNumber(2));
    await user.keyboard("{Escape}");
    await user.keyboard("{Shift>}");
    await user.click(rowNumber(3));
    await user.keyboard("{/Shift}");
    await user.click(rowNumber(3));
    expect(menuItems()).toContain("Delete 2 Rows");
    await user.click(screen.getByRole("menuitem", { name: "Delete 2 Rows" }));

    expect(onChange).toHaveBeenLastCalledWith("Name\nAda");
  });
});

describe("CsvTableEditor right-click menu", () => {
  it("mirrors the menus for the selection, without inserting above or deleting the header", async () => {
    const { user, onChange } = setup("Name,Age\nAda,36");

    await user.pointer({ keys: "[MouseRight]", target: header("Name") });
    const items = menuItems();
    expect(items).not.toContain("Insert Row Above");
    expect(items).not.toContain("Delete Row");
    expect(items).toEqual(
      expect.arrayContaining([
        "Insert Row Below",
        "Sort A to Z",
        "Filter…",
        "Align Left",
        "Wrap Text",
        "Delete Column",
      ]),
    );
    await user.click(screen.getByRole("menuitem", { name: "Insert Row Below" }));
    expect(onChange).toHaveBeenLastCalledWith("Name,Age\n,\nAda,36");

    await user.pointer({ keys: "[MouseRight]", target: cell("36") });
    await user.click(screen.getByRole("menuitem", { name: "Delete Row" }));
    expect(onChange).toHaveBeenLastCalledWith("Name,Age\n,");
  });

  it("opens from the keyboard with Shift+F10", async () => {
    const { user } = setup("Name\nAda");

    await user.click(cell("Ada"));
    await user.keyboard("{Shift>}{F10}{/Shift}");

    expect(menuItems()).toContain("Insert Row Above");
  });
});

describe("CsvTableEditor moving columns", () => {
  it("moves a column with Shift+Right and Shift+Left on its handle, header included", async () => {
    const { user, onChange } = setup("Name,Age,City\nAda,36,Rio");

    await user.click(screen.getByRole("columnheader", { name: "Name" }));
    await user.keyboard("{ArrowUp}{Shift>}{ArrowRight}{/Shift}");
    expect(onChange).toHaveBeenLastCalledWith("Age,Name,City\n36,Ada,Rio");
    expect(screen.getByRole("button", { name: "Move Name" })).toHaveFocus();

    await user.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    expect(onChange).toHaveBeenLastCalledWith("Name,Age,City\nAda,36,Rio");
  });

  it("reaches a row's number with Left from its first cell, and moves the row from there", async () => {
    const { user, onChange } = setup("N,M\na,1\nb,2\nc,3");

    await user.click(cell("1"));
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(rowNumber(1)).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(rowNumber(2)).toHaveFocus();
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(onChange).toHaveBeenLastCalledWith("N,M\na,1\nc,3\nb,2");
    expect(rowNumber(3)).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(grid()).toHaveFocus();
    expect(cell("b")).toHaveAttribute("data-active");
    await user.keyboard("{ArrowLeft}{Escape}");
    expect(grid()).toHaveFocus();
  });

  it("reaches a column's handle with Up from its header, and moves the column from there", async () => {
    const { user, onChange } = setup("Name,Age,City\nAda,36,Rio");

    await user.click(cell("36"));
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(screen.getByRole("button", { name: "Move Age" })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("button", { name: "Move Name" })).toHaveFocus();
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(onChange).toHaveBeenLastCalledWith("Age,Name,City\n36,Ada,Rio");
    expect(screen.getByRole("button", { name: "Move Name" })).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(grid()).toHaveFocus();
    expect(header("Name")).toHaveAttribute("data-active");
  });

  it("moves the selected rows together", async () => {
    const { user, onChange } = setup("N\na\nb\nc\nd");

    await user.click(rowNumber(1));
    await user.keyboard("{Escape}");
    await user.keyboard("{Shift>}");
    await user.click(rowNumber(2));
    await user.keyboard("{/Shift}");
    rowNumber(2).focus();
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");

    expect(onChange).toHaveBeenLastCalledWith("N\nc\na\nb\nd");
  });
});

describe("CsvTableEditor filters", () => {
  it("hides the rows whose values are unchecked, and counts the rows shown", async () => {
    const { user, lastStatus } = setup("City\nRio\nLima\nRio\nOslo");

    await openColumnMenu(user, "City");
    await user.click(screen.getByRole("menuitem", { name: "Filter…" }));
    const panel = screen.getByRole("dialog", { name: "Filter City" });
    expect(
      within(panel)
        .getAllByRole("checkbox")
        .map((box) => box.parentElement?.textContent),
    ).toEqual(["Select All", "Lima", "Oslo", "Rio"]);
    await user.click(within(panel).getByRole("checkbox", { name: "Rio" }));

    expect(screen.queryByRole("gridcell", { name: "Rio" })).toBeNull();
    expect(lastStatus()?.rows).toEqual({ shown: 2, total: 4 });
    expect(screen.getByRole("img", { name: "Filtered" })).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await openColumnMenu(user, "City");
    await user.click(screen.getByRole("menuitem", { name: "Clear Filter" }));
    expect(screen.getAllByRole("gridcell", { name: "Rio" })).toHaveLength(2);
    expect(lastStatus()?.rows).toBeNull();
  });

  it("keeps the rows whose value contains the text, ignoring case, and never changes the file", async () => {
    const { user, onChange } = setup("City\nRio\nLima\nOslo");

    await openColumnMenu(user, "City");
    await user.click(screen.getByRole("menuitem", { name: "Filter…" }));
    await user.keyboard("LI");

    expect(screen.getAllByRole("gridcell").map((item) => item.textContent)).toEqual(["Lima"]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps showing a row added while a filter is set, and moves between the rows shown", async () => {
    const { user, onChange } = setup("City\nRio\nLima\nOslo");

    await openColumnMenu(user, "City");
    await user.click(screen.getByRole("menuitem", { name: "Filter…" }));
    await user.click(screen.getByRole("checkbox", { name: "Lima" }));
    await user.keyboard("{Escape}");
    await user.click(cell("Rio"));
    await user.keyboard("{ArrowDown}x{Enter}");
    expect(onChange).toHaveBeenLastCalledWith("City\nRio\nLima\nx");

    await user.click(screen.getByRole("button", { name: "Add row" }));
    // The header, Rio, x, and the row added; Lima stays hidden.
    expect(screen.getAllByRole("row")).toHaveLength(4);
    await user.pointer({ keys: "[MouseRight]", target: cell("x") });
    await user.click(screen.getByRole("menuitem", { name: "Clear All Filters" }));
    expect(screen.getAllByRole("row")).toHaveLength(5);
  });
});

describe("CsvTableEditor find with a filter set", () => {
  it("passes over the rows the filter hides, and searches again as the filter changes", async () => {
    const user = userEvent.setup();
    const findTargetRef = createRef<FindTarget>();
    const onShownRowsChange = vi.fn();
    render(
      <CsvTableEditor
        content={"City,Note\nRio,sun\nLima,sun\nOslo,snow"}
        onChange={() => {}}
        findTargetRef={findTargetRef}
        onShownRowsChange={onShownRowsChange}
      />,
    );
    const run = (action: (target: FindTarget) => unknown) => {
      let result: unknown;
      act(() => {
        result = action(findTargetRef.current!);
      });
      return result;
    };
    expect(run((target) => target.search({ text: "sun", ...LITERAL }))).toMatchObject({ total: 2, current: 1 });

    await openColumnMenu(user, "City");
    await user.click(screen.getByRole("menuitem", { name: "Filter…" }));
    await user.click(screen.getByRole("checkbox", { name: "Rio" }));
    await user.keyboard("{Escape}");

    expect(onShownRowsChange).toHaveBeenCalled();
    expect(run((target) => target.refresh())).toMatchObject({ total: 1, current: 1 });
    expect(screen.getByRole("gridcell", { name: "sun" })).toHaveAttribute("data-find-match", "current");
    // Replace All changes only the matches shown, as the find bar counts them.
    run((target) => target.replaceAll("rain"));
    await user.pointer({ keys: "[MouseRight]", target: cell("rain") });
    await user.click(screen.getByRole("menuitem", { name: "Clear All Filters" }));
    expect(screen.getAllByRole("gridcell").map((item) => item.textContent)).toEqual([
      "Rio",
      "sun",
      "Lima",
      "rain",
      "Oslo",
      "snow",
    ]);
  });
});

describe("CsvTableEditor alignment and widths", () => {
  it("aligns the selection from the cell bar, pressing the button the selection has, and keeps it on the device", async () => {
    const storage = memoryStorage();
    const { user } = setup("Name,Age\nAda,36", { store: createTableStore({ storage, now: () => 1 }) });

    await user.click(cell("36"));
    expect(screen.getByRole("button", { name: "Align Right" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Align Center" }));

    expect(screen.getByRole("button", { name: "Align Center" })).toHaveAttribute("aria-pressed", "true");
    expect(cell("36").querySelector("[data-cell-text]")).toHaveClass("text-center");
    expect(JSON.parse(storage.values.get(TABLES_STORAGE_KEY)!).files["folder/data.csv"].cells).toEqual({
      "1,1": { align: "center" },
    });
  });

  it("shows the look the device kept for the file", () => {
    const storage = memoryStorage({
      [TABLES_STORAGE_KEY]: JSON.stringify({
        version: 1,
        files: { "folder/data.csv": { usedAt: 1, columns: { "0": { width: 200, align: "right", wrap: true } } } },
      }),
    });
    setup("Name,Age\nAda,36", { store: createTableStore({ storage, now: () => 2 }) });

    expect(cell("Ada").querySelector("[data-cell-text]")).toHaveClass("text-right", "whitespace-pre-wrap");
    expect(cell("Ada")).toHaveStyle({ width: "200px" });
  });

  it("wraps the columns the selection touches, and the kept look follows a column move", async () => {
    const storage = memoryStorage();
    const { user } = setup("Name,Age\nAda,36", { store: createTableStore({ storage, now: () => 1 }) });

    await user.click(cell("Ada"));
    await user.click(screen.getByRole("button", { name: "Wrap Text" }));
    expect(screen.getByRole("button", { name: "Wrap Text" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("columnheader", { name: "Name" }));
    await user.keyboard("{ArrowUp}{Shift>}{ArrowRight}{/Shift}");

    expect(JSON.parse(storage.values.get(TABLES_STORAGE_KEY)!).files["folder/data.csv"].columns).toEqual({
      "1": { wrap: true },
    });
  });

  it("fits a column to its widest value when its edge is double-clicked", async () => {
    const storage = memoryStorage();
    const { user } = setup("Name\nAda Lovelace Countess of Lovelace", {
      store: createTableStore({ storage, now: () => 1 }),
    });

    const edge = header("Name").querySelector("[data-column-resize]")!;
    await user.dblClick(edge);

    const width = JSON.parse(storage.values.get(TABLES_STORAGE_KEY)!).files["folder/data.csv"].columns["0"].width;
    expect(width).toBeGreaterThan(120);
    expect(width).toBeLessThanOrEqual(600);
  });
});

describe("CsvTableEditor fill handle and figures", () => {
  it("continues a column of numbers that grow by one step, as one step undo takes back", async () => {
    const { user, onChange } = setup("N\n1\n2\n\n\n");

    await user.click(cell("1"));
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    const handle = grid().querySelector("[data-fill-handle]")!;
    // jsdom lays nothing out, so the grid's corner is at 0,0: row 4 starts at 32 * 4.
    fireEvent.pointerDown(handle, { button: 0, clientX: 60, clientY: 40 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 32 * 4 + 10 });
    fireEvent.pointerUp(window, { clientX: 60, clientY: 32 * 4 + 10 });
    expect(onChange).toHaveBeenLastCalledWith("N\n1\n2\n3\n4\n");

    await user.keyboard("{Control>}z{/Control}");
    expect(onChange).toHaveBeenLastCalledWith("N\n1\n2\n\n\n");
  });

  it("reports the sum, average, and count of the selection's numbers", async () => {
    const { user, lastStatus } = setup("A,B\n1,x\n2.5,4");

    await user.click(cell("1"));
    await user.keyboard("{Shift>}{ArrowDown}{ArrowRight}{/Shift}");

    expect(lastStatus()?.figures).toEqual({ sum: 7.5, average: 2.5, count: 3 });
  });
});

describe("CsvTableEditor Table commands", () => {
  it("runs the palette's commands on the selection", async () => {
    const { user, onChange } = setup("Name\nbob\nAda");

    await user.click(cell("bob"));
    act(() => void runTableAction("sortAscending"));
    expect(onChange).toHaveBeenLastCalledWith("Name\nAda\nbob");
    act(() => void runTableAction("insertRowAbove"));
    expect(onChange).toHaveBeenLastCalledWith("Name\n\nAda\nbob");
  });
});
