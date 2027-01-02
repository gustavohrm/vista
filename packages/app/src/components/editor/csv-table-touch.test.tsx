import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CsvTableEditor } from "./csv-table-editor";

/** Renders the table as the editor pane does: its edits become the content it is given next. */
function Table({ initial }: { initial: string }) {
  const [content, setContent] = useState(initial);
  return <CsvTableEditor content={content} onChange={setContent} />;
}

const grid = () => screen.getByRole("grid");
const cell = (name: string) => screen.getByRole("gridcell", { name });
const selectedNames = () =>
  [...grid().querySelectorAll('[role="gridcell"][aria-selected="true"]')].map((item) => item.textContent);
const menus = () => screen.queryAllByRole("menu");

const TOUCH = { pointerType: "touch", pointerId: 7, button: 0 } as const;

/** A finger down and up again in place, with the click the browser fires after it. */
function tap(element: Element, at = { clientX: 10, clientY: 10 }) {
  fireEvent.pointerDown(element, { ...TOUCH, ...at });
  fireEvent.pointerUp(element, { ...TOUCH, ...at });
  fireEvent.click(element, at);
}

// The main pointer is a finger, as `(pointer: coarse)` reports on a touch screen.
const originalMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === "(pointer: coarse)",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = originalMatchMedia;
  vi.useRealTimers();
});

describe("CsvTableEditor on a touch screen", () => {
  it("makes a tapped cell active, and edits it on a second tap", () => {
    render(<Table initial={"Name,Age\nAda,36\nBob,41"} />);

    tap(cell("Ada"));
    expect(cell("Ada")).toHaveAttribute("data-active");
    expect(screen.queryByRole("textbox", { name: "Name, row 1" })).toBeNull();

    tap(cell("Ada"));
    expect(screen.getByRole("textbox", { name: "Name, row 1" })).toHaveFocus();
  });

  it("leaves the selection as it was when the finger drags to scroll", () => {
    render(<Table initial={"Name,Age\nAda,36\nBob,41"} />);
    tap(cell("Ada"));

    fireEvent.pointerDown(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 80 });
    fireEvent.pointerMove(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 40 });
    // The browser takes the gesture over as a scroll.
    fireEvent.pointerCancel(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 40 });

    expect(cell("Ada")).toHaveAttribute("data-active");
  });

  it("opens the right-click menu on a long press, where the browser fires no contextmenu", () => {
    vi.useFakeTimers();
    render(<Table initial={"Name,Age\nAda,36\nBob,41"} />);

    fireEvent.pointerDown(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 80 });
    act(() => void vi.advanceTimersByTime(600));

    expect(menus()).toHaveLength(1);
    expect(screen.getByRole("menuitem", { name: "Insert Row Above" })).toBeInTheDocument();
    expect(cell("Bob")).toHaveAttribute("data-active");
    // The browser's own contextmenu, where it fires one, and the click as the finger lifts open nothing more.
    fireEvent.contextMenu(cell("Bob"), { clientX: 10, clientY: 80 });
    fireEvent.pointerUp(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 80 });
    fireEvent.click(cell("Bob"), { clientX: 10, clientY: 80 });
    expect(menus()).toHaveLength(1);
    expect(screen.queryByRole("textbox", { name: "Name, row 2" })).toBeNull();
  });

  it("opens the menu once where the browser's contextmenu comes before the long press", () => {
    vi.useFakeTimers();
    render(<Table initial={"Name,Age\nAda,36\nBob,41"} />);

    fireEvent.pointerDown(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 80 });
    fireEvent.contextMenu(cell("Bob"), { clientX: 10, clientY: 80 });
    act(() => void vi.advanceTimersByTime(600));

    expect(menus()).toHaveLength(1);
  });

  it("opens no menu when the finger moves or lifts before the long press", () => {
    vi.useFakeTimers();
    render(<Table initial={"Name,Age\nAda,36\nBob,41"} />);

    fireEvent.pointerDown(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 80 });
    fireEvent.pointerMove(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 60 });
    act(() => void vi.advanceTimersByTime(600));
    expect(menus()).toHaveLength(0);

    fireEvent.pointerDown(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 80 });
    fireEvent.pointerUp(cell("Bob"), { ...TOUCH, clientX: 10, clientY: 80 });
    act(() => void vi.advanceTimersByTime(600));
    expect(menus()).toHaveLength(0);
  });

  it("extends the selection by dragging the handles at its corners", () => {
    render(<Table initial={"A,B\n1,x\n2,y\n3,z"} />);
    tap(cell("2"));
    const handle = (corner: string) => grid().querySelector(`[data-selection-handle="${corner}"]`)!;
    expect(handle("start")).not.toBeNull();
    expect(handle("end")).not.toBeNull();

    // jsdom lays nothing out, so the grid's corner is at 0,0: row 3 starts at 32 * 3, column B at 48 + 120.
    fireEvent.pointerDown(handle("end"), { ...TOUCH, clientX: 60, clientY: 32 * 3 });
    fireEvent.pointerMove(window, { ...TOUCH, clientX: 48 + 130, clientY: 32 * 3 + 10 });
    fireEvent.pointerUp(window, { ...TOUCH, clientX: 48 + 130, clientY: 32 * 3 + 10 });
    expect(selectedNames()).toEqual(["2", "y", "3", "z"]);

    fireEvent.pointerDown(handle("start"), { ...TOUCH, clientX: 48, clientY: 64 });
    fireEvent.pointerMove(window, { ...TOUCH, clientX: 60, clientY: 32 + 10 });
    fireEvent.pointerUp(window, { ...TOUCH, clientX: 60, clientY: 32 + 10 });
    expect(selectedNames()).toEqual(["1", "x", "2", "y", "3", "z"]);
  });
});
