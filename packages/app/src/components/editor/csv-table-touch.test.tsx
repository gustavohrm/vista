import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CsvTableEditor } from "./csv-table-editor";

/** Renders the table as the editor pane does: its edits become the content it is given next. */
function Table({ initial }: { initial: string }) {
  const [content, setContent] = useState(initial);
  return <CsvTableEditor content={content} onChange={setContent} />;
}

const cell = (name: string) => screen.getByRole("gridcell", { name });
const menus = () => screen.queryAllByRole("menu");

const TOUCH = { pointerType: "touch", pointerId: 7, button: 0 } as const;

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
    expect(screen.queryByRole("textbox", { name: "Name · 2" })).toBeNull();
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
});
