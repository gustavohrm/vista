import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ExplorerResizeHandle } from "./explorer-resize-handle";

// jsdom has no pointer capture, which a drag in the browser uses to keep the pointer's moves while it leaves the edge.
beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderHandle(width: number) {
  const onResize = vi.fn();
  const onCommit = vi.fn();
  const { unmount } = render(<ExplorerResizeHandle width={width} onResize={onResize} onCommit={onCommit} />);
  return { unmount, handle: screen.getByRole("separator", { name: "Resize Explorer" }), onResize, onCommit };
}

describe("ExplorerResizeHandle", () => {
  it("moves the edge by 16px with the arrow keys", async () => {
    const user = userEvent.setup();
    const { handle, onCommit } = renderHandle(256);

    handle.focus();
    await user.keyboard("{ArrowRight}");
    expect(onCommit).toHaveBeenLastCalledWith(272);
    await user.keyboard("{ArrowLeft}");
    expect(onCommit).toHaveBeenLastCalledWith(240);
  });

  it("keeps the width at 200px or more, and within 40% of the window", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(1000);

    const narrow = renderHandle(200);
    narrow.handle.focus();
    await user.keyboard("{ArrowLeft}");
    expect(narrow.onCommit).toHaveBeenLastCalledWith(200);
    narrow.unmount();

    const { handle, onResize, onCommit } = renderHandle(390);
    fireEvent.pointerDown(handle, { button: 0, clientX: 390, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 900, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(400);
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onCommit).toHaveBeenCalledOnce();
    expect(onCommit).toHaveBeenCalledWith(400);
  });

  it("starts from, and announces, the width a narrow window shows rather than the one stored", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(900);
    const { handle, onCommit } = renderHandle(480);

    expect(handle).toHaveAttribute("aria-valuenow", "360");
    expect(handle).toHaveAttribute("aria-valuemax", "360");
    handle.focus();
    await user.keyboard("{ArrowLeft}");
    expect(onCommit).toHaveBeenLastCalledWith(344);
  });

  it("moves from the width shown after the window narrows, before any render", async () => {
    const user = userEvent.setup();
    const innerWidth = vi.spyOn(window, "innerWidth", "get").mockReturnValue(1200);
    const { handle, onResize, onCommit } = renderHandle(480);

    innerWidth.mockReturnValue(900);
    handle.focus();
    await user.keyboard("{ArrowLeft}");
    expect(onCommit).toHaveBeenLastCalledWith(344);

    fireEvent.pointerDown(handle, { button: 0, clientX: 480, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 470, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(350);
  });

  it("follows a drag and keeps the width only once it ends", () => {
    const { handle, onResize, onCommit } = renderHandle(256);

    fireEvent.pointerDown(handle, { button: 0, clientX: 256, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 300, pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(300);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onCommit).toHaveBeenCalledWith(300);
  });

  it("returns to the default width on a double-click", async () => {
    const user = userEvent.setup();
    const { handle, onCommit } = renderHandle(400);

    await user.dblClick(handle);
    expect(onCommit).toHaveBeenLastCalledWith(256);
  });
});
