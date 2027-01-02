import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { runEditingAction } from "../../commands/editing";
import { CsvTableEditor } from "./csv-table-editor";
import type { FindTarget } from "./find-target";

const LITERAL = { caseSensitive: false, wholeWord: false, regexp: false };

/** Renders the table as the editor pane does: its edits become the content it is given next. */
function Table({ initial, onChange }: { initial: string; onChange?: (content: string) => void }) {
  const [content, setContent] = useState(initial);
  return (
    <CsvTableEditor
      content={content}
      onChange={(next) => {
        setContent(next);
        onChange?.(next);
      }}
    />
  );
}

function setup(initial: string) {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const view = render(<Table initial={initial} onChange={onChange} />);
  return { user, onChange, ...view };
}

const grid = () => screen.getByRole("grid");
const cell = (name: string) => screen.getByRole("gridcell", { name });
const header = (name: string) => screen.getByRole("columnheader", { name });
const location = () => document.querySelector("[data-cell-location]")?.textContent;
/** Fires a clipboard event on the focused element, as the keys do; jsdom's own events carry no data. */
function fireClipboard(type: "copy" | "cut" | "paste", data = new Map<string, string>()) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      setData: (format: string, value: string) => data.set(format, value),
      getData: (format: string) => data.get(format) ?? "",
    },
  });
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(event);
  });
  return data;
}

const selectedCount = () => grid().querySelectorAll('[aria-selected="true"]').length;

describe("CsvTableEditor", () => {
  it("writes back the records' line break, not one found inside a quoted cell", async () => {
    const { user, onChange } = setup('"a\r\nb",c\nx,y');

    await user.dblClick(cell("y"));
    await user.keyboard("z{Enter}");

    expect(onChange).toHaveBeenLastCalledWith('"a\r\nb",c\nx,yz');
  });

  it("edits the first record as the header, and shows no row for the final line break", async () => {
    const { user, onChange } = setup("Name,Age\nAda,36\n");

    expect(screen.getAllByRole("row")).toHaveLength(2);
    await user.click(header("Name"));
    await user.keyboard("First{Enter}");
    expect(onChange).toHaveBeenLastCalledWith("First,Age\nAda,36\n");
    await user.click(cell("36"));
    await user.keyboard("5{Enter}");

    expect(onChange).toHaveBeenLastCalledWith("First,Age\nAda,5\n");
  });

  it("adds a row under the last one and a column after the last one", async () => {
    const { user, onChange } = setup("Name,Age\nAda,36\n");

    await user.click(screen.getByRole("button", { name: "Add row" }));
    expect(onChange).toHaveBeenLastCalledWith("Name,Age\nAda,36\n,\n");
    await user.click(screen.getByRole("button", { name: "Add column" }));

    expect(onChange).toHaveBeenLastCalledWith("Name,Age,\nAda,36,\n,,\n");
  });

  it("adds a row to a one-column file with no final line break", async () => {
    const { user, onChange } = setup("Name\nAda");

    await user.click(screen.getByRole("button", { name: "Add row" }));

    // An empty record of one field is written as "", since an empty line would be no record at all.
    expect(onChange).toHaveBeenLastCalledWith('Name\nAda\n""');
    cleanup();
    render(<CsvTableEditor content={onChange.mock.lastCall?.[0] as string} onChange={() => {}} />);
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("moves a row with Shift+Down on its number, keeping focus on it", async () => {
    const { user, onChange } = setup("Name\nAda\nBob\n");

    act(() => screen.getByRole("button", { name: "Move row 1" }).focus());
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");

    expect(onChange).toHaveBeenLastCalledWith("Name\nBob\nAda\n");
    expect(screen.getByRole("button", { name: "Move row 2" })).toHaveFocus();
  });

  it("draws only the rows in view", () => {
    const rows = Array.from({ length: 5000 }, (_, index) => `r${index},v${index}`).join("\n");
    render(<CsvTableEditor content={`A,B\n${rows}\n`} onChange={() => {}} />);

    expect(grid()).toHaveAttribute("aria-rowcount", "5001");
    expect(screen.getAllByRole("row").length).toBeLessThan(60);
    expect(screen.queryByRole("gridcell", { name: "v4000" })).toBeNull();
  });
});

describe("CsvTableEditor keys and selection", () => {
  it("moves the active cell with the arrows, Tab, and Ctrl+arrows, and names it in the cell bar", async () => {
    const { user } = setup("Name,Price\nTea,4\nCake,5\nPie,6\n");

    await user.click(cell("Tea"));
    expect(location()).toBe("Name, row 1");
    await user.keyboard("{ArrowDown}{Tab}");
    expect(location()).toBe("Price, row 2");
    await user.keyboard("{Control>}{ArrowDown}{/Control}");
    expect(location()).toBe("Price, row 3");
    await user.keyboard("{Control>}{Home}{/Control}");

    expect(location()).toBe("Name, header");
    expect(grid()).toHaveAttribute("aria-activedescendant", header("Name").id);
  });

  it("selects a range with Shift, a column by its header, and everything with Ctrl+A", async () => {
    const { user } = setup("Name,Price\nTea,4\nCake,5\n");

    await user.click(cell("Tea"));
    await user.keyboard("{Shift>}{ArrowRight}{ArrowDown}{/Shift}");
    expect(selectedCount()).toBe(4);
    await user.click(header("Price"));
    expect(cell("4")).toHaveAttribute("aria-selected", "true");
    expect(cell("Tea")).toHaveAttribute("aria-selected", "false");
    await user.keyboard("{Control>}a{/Control}");
    expect(selectedCount()).toBe(6);
    await user.keyboard("{Escape}");

    expect(selectedCount()).toBe(1);
  });

  it("adds cells with Ctrl+click, a range with Shift+click, and rows by their numbers", async () => {
    const { user } = setup("A,B\n1,2\n3,4\n5,6\n");

    await user.click(cell("1"));
    await user.keyboard("{Control>}");
    await user.click(cell("6"));
    await user.keyboard("{/Control}");
    expect(selectedCount()).toBe(2);
    await user.keyboard("{Shift>}");
    await user.click(cell("3"));
    await user.keyboard("{/Shift}");
    expect(cell("5")).toHaveAttribute("aria-selected", "true");
    // Row 1 is not wholly selected, so pressing its number selects it alone.
    await user.click(screen.getByRole("button", { name: "Move row 1" }));

    expect(cell("1")).toHaveAttribute("aria-selected", "true");
    expect(cell("2")).toHaveAttribute("aria-selected", "true");
    expect(selectedCount()).toBe(2);
  });

  it("clears the selected cells with Delete", async () => {
    const { user, onChange } = setup("A,B\n1,2\n");

    await user.click(cell("1"));
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}{Delete}");

    expect(onChange).toHaveBeenLastCalledWith("A,B\n,\n");
  });
});

describe("CsvTableEditor editing", () => {
  it("edits the value with F2, keeps it with Escape, and writes on Tab", async () => {
    const { user, onChange } = setup("A,B\nx,y\n");

    await user.click(cell("x"));
    await user.keyboard("{F2}1{Escape}");
    expect(onChange).not.toHaveBeenCalled();
    expect(grid()).toHaveFocus();
    await user.keyboard("{F2}1{Tab}");

    expect(onChange).toHaveBeenLastCalledWith("A,B\nx1,y\n");
    expect(location()).toBe("B, row 1");
  });

  it("adds a line break with Alt+Enter, and shows the first line of a multi-line value", async () => {
    const { user, onChange } = setup("A\nx\n");

    await user.click(cell("x"));
    await user.keyboard("{Enter}{Alt>}{Enter}{/Alt}y{Enter}");

    expect(onChange).toHaveBeenLastCalledWith('A\n"x\ny"\n');
    expect(cell("x…")).toBeInTheDocument();
  });

  it("edits the active cell in the cell bar, reached with F6", async () => {
    const { user, onChange } = setup("A\nx\n");

    await user.click(cell("x"));
    await user.keyboard("{F6}");
    const field = screen.getByRole("textbox", { name: "Value of A, row 1" });
    expect(field).toHaveFocus();
    expect(field).toHaveValue("x");
    await user.keyboard("z{Enter}");

    expect(onChange).toHaveBeenLastCalledWith("A\nxz\n");
    expect(grid()).toHaveFocus();
  });

  it("undoes and redoes an edit, restoring the selection it had", async () => {
    const { user, onChange } = setup("A,B\n1,2\n");

    await user.click(cell("2"));
    await user.keyboard("9{Enter}");
    await user.click(cell("1"));
    await user.keyboard("{Control>}z{/Control}");
    expect(onChange).toHaveBeenLastCalledWith("A,B\n1,2\n");
    expect(location()).toBe("B, row 1");
    await user.keyboard("{Control>}y{/Control}");

    expect(onChange).toHaveBeenLastCalledWith("A,B\n1,9\n");
  });

  it("drops the history when the file changes from outside", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<CsvTableEditor content={"A\n1\n"} onChange={onChange} />);
    await user.click(cell("1"));
    await user.keyboard("2{Enter}");
    rerender(<CsvTableEditor content={"A\n7\n"} onChange={onChange} />);
    onChange.mockClear();
    await user.click(cell("7"));
    await user.keyboard("{Control>}z{/Control}");

    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows a cut value whole in a tooltip after the pointer rests on it", async () => {
    const { user } = setup('A\n"first\nsecond"\n');

    await user.hover(cell("first…"));

    expect(await screen.findByRole("tooltip")).toHaveTextContent("first second");
  });
});

describe("CsvTableEditor clipboard", () => {
  it("copies the selection as tab-separated values and pastes it elsewhere", async () => {
    const { user, onChange } = setup("A,B\n1,2\n,\n");

    await user.click(cell("1"));
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    const copied = fireClipboard("copy");
    expect(copied.get("text/plain")).toBe("1\t2");
    expect(copied.get("text/html")).toBe("<table><tr><td>1</td><td>2</td></tr></table>");
    await user.keyboard("{ArrowDown}");
    fireClipboard("paste", copied);

    expect(onChange).toHaveBeenLastCalledWith("A,B\n1,2\n1,2\n");
  });

  it("grows the table to fit what is pasted, and fills the selection with one value", async () => {
    const { user, onChange } = setup("A\n1\n2\n");

    await user.click(cell("2"));
    await user.paste("x\ty\nz\tw");
    expect(onChange).toHaveBeenLastCalledWith("A,\n1,\nx,y\nz,w\n");
    await user.click(cell("1"));
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    await user.paste("q");

    expect(onChange).toHaveBeenLastCalledWith("A,\nq,\nq,y\nz,w\n");
  });

  it("cuts the selection, clearing it, as one step undo puts back", async () => {
    const { user, onChange } = setup("A,B\n1,2\n");

    await user.click(cell("1"));
    expect(fireClipboard("cut").get("text/plain")).toBe("1");
    expect(onChange).toHaveBeenLastCalledWith("A,B\n,2\n");
    await user.keyboard("{Control>}z{/Control}");

    expect(onChange).toHaveBeenLastCalledWith("A,B\n1,2\n");
  });

  it("cuts only the first of several ranges, the one the clipboard takes", async () => {
    const { user, onChange } = setup("A,B\n1,2\n3,4\n");

    await user.click(cell("1"));
    await user.keyboard("{Control>}");
    await user.click(cell("4"));
    await user.keyboard("{/Control}");
    expect(fireClipboard("cut").get("text/plain")).toBe("1");

    expect(onChange).toHaveBeenLastCalledWith("A,B\n,2\n3,4\n");
  });

  it("runs the Edit menu's undo and select all on the grid", async () => {
    const { user, onChange } = setup("A\n1\n");

    await user.click(cell("1"));
    await user.keyboard("2{Enter}");
    await act(() => runEditingAction("undo"));
    expect(onChange).toHaveBeenLastCalledWith("A\n1\n");
    await act(() => runEditingAction("selectAll"));

    expect(selectedCount()).toBe(2);
  });
});

describe("CsvTableEditor find", () => {
  it("finds a value in a row that is not drawn, scrolling it into view", () => {
    const findTargetRef = createRef<FindTarget>();
    const rows = Array.from({ length: 3000 }, (_, index) => `r${index}`).join("\n");
    render(<CsvTableEditor content={`A\n${rows}\nneedle\n`} onChange={() => {}} findTargetRef={findTargetRef} />);

    let result;
    act(() => {
      result = findTargetRef.current?.search({ text: "needle", ...LITERAL });
    });

    expect(result).toMatchObject({ total: 1, current: 1 });
    expect(cell("needle")).toHaveAttribute("data-find-match", "current");
  });

  it("replaces every match in the records, header included", () => {
    const findTargetRef = createRef<FindTarget>();
    const onChange = vi.fn();
    render(<CsvTableEditor content={"Age,Name\nAlice,30\n"} onChange={onChange} findTargetRef={findTargetRef} />);

    act(() => {
      findTargetRef.current?.search({ text: "a", ...LITERAL });
      findTargetRef.current?.replaceAll("4");
    });

    expect(onChange).toHaveBeenLastCalledWith("4ge,N4me\n4lice,30\n");
    expect(within(grid()).getByRole("columnheader", { name: "4ge" })).toBeInTheDocument();
  });
});
