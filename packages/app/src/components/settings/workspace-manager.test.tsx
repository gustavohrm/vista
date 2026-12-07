import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_SETTINGS } from "../../domain/settings";
import type { FolderStatus } from "../workspace/workspace-switcher";
import { WorkspacePage, type WorkspaceLock } from "./workspace-manager";

function renderPage(overrides: Partial<ComponentProps<typeof WorkspacePage>> = {}, homeStatus: FolderStatus = "ready") {
  const props: ComponentProps<typeof WorkspacePage> = {
    workspace: {
      id: "w",
      name: "Research",
      icon: "folder",
      color: "neutral",
      folders: [{ id: "f", name: "notes", status: homeStatus }],
    },
    isOpen: false,
    storage: "folder",
    canStoreInFolder: homeStatus === "ready",
    lock: null,
    settings: {},
    vistaSettings: DEFAULT_SETTINGS,
    onOpen: vi.fn(),
    onAllowAccess: vi.fn(),
    onChange: vi.fn(),
    onAddFolder: vi.fn(),
    onRemoveFolder: vi.fn(),
    onChangeStorage: vi.fn(),
    onDelete: vi.fn(),
    ...overrides,
  };
  const { rerender } = render(<WorkspacePage {...props} />);
  return {
    ...props,
    rerender: (changes: Partial<ComponentProps<typeof WorkspacePage>>) =>
      rerender(<WorkspacePage {...props} {...changes} />),
  };
}

describe("WorkspacePage", () => {
  it("drops a colour the picker showed but didn't commit once another colour is chosen", () => {
    const props = renderPage();
    const picker = screen.getByLabelText("Custom colour");
    const swatch = picker.closest("label")!;
    const idle = swatch.style.background;

    fireEvent.input(picker, { target: { value: "#123456" } });
    expect(swatch.style.background).not.toBe(idle);
    // The picker is dismissed, and a palette swatch is chosen instead.
    props.rerender({ workspace: { ...props.workspace, color: "rose" } });

    expect(swatch.style.background).toBe(idle);
  });

  it("offers Open for a workspace that isn't open", async () => {
    const user = userEvent.setup();
    const props = renderPage();

    await user.click(screen.getByRole("button", { name: "Open" }));

    expect(props.onOpen).toHaveBeenCalledOnce();
  });

  it("has no Open button for the open workspace", () => {
    renderPage({ isOpen: true });

    expect(screen.queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
  });

  it("offers where the details are kept while the home folder is ready", () => {
    renderPage();

    expect(screen.getByRole("radio", { name: "On this device" })).toBeInTheDocument();
  });

  // Moving the details either way reads or writes the home folder, so a choice it can't act on is hidden.
  it.each<FolderStatus>(["needs-permission", "unavailable"])(
    "offers no storage choice while the home folder is %s",
    (status) => {
      renderPage({}, status);

      expect(screen.queryByRole("radio", { name: "On this device" })).not.toBeInTheDocument();
    },
  );

  it("asks for access to the home folder before its details can be changed", async () => {
    const user = userEvent.setup();
    const props = renderPage({ lock: "needs-permission" }, "needs-permission");

    expect(screen.getByRole("textbox", { name: "Name" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Allow Access" }));
    expect(props.onAllowAccess).toHaveBeenCalledOnce();
  });

  // Most reads finish in milliseconds, so the message waits for a slow one rather than flash on every page.
  it("disables the details while the file is read, and says so only once the read is slow", () => {
    vi.useFakeTimers();
    try {
      const props = renderPage({ lock: "loading" });

      expect(screen.getByRole("textbox", { name: "Name" })).toBeDisabled();
      expect(screen.queryByText("Reading the workspace's details…")).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(300));
      expect(screen.getByRole("status")).toHaveTextContent("Reading the workspace's details…");

      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(props.onDelete).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("never shows the reading message for a read that finishes quickly", () => {
    vi.useFakeTimers();
    try {
      const props = renderPage({ lock: "loading" });

      act(() => vi.advanceTimersByTime(100));
      props.rerender({ lock: null });
      act(() => vi.advanceTimersByTime(1000));

      expect(screen.queryByText("Reading the workspace's details…")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each<[WorkspaceLock, string]>([
    ["unavailable", `"notes" isn't found, so the details kept in it can't be changed.`],
    ["unreadable", `"notes" holds workspace details this version of Vista can't read, so they can't be changed here.`],
  ])("disables the details while the file is %s, and still deletes", async (lock, message) => {
    const user = userEvent.setup();
    const props = renderPage({ lock });

    expect(screen.getByRole("status")).toHaveTextContent(message);
    expect(screen.getByRole("textbox", { name: "Name" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add Folder to Workspace" })).toBeDisabled();
    expect(screen.queryByRole("radio", { name: "On this device" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(props.onDelete).toHaveBeenCalledOnce();
  });

  it("applies a valid name as it is typed, and keeps the old one while it is empty", async () => {
    const user = userEvent.setup();
    const props = renderPage();
    const name = screen.getByRole("textbox", { name: "Name" });

    await user.clear(name);
    expect(props.onChange).not.toHaveBeenCalled();
    expect(within(screen.getByRole("alert")).getByText(/The name stays/)).toBeInTheDocument();

    await user.type(name, "Lab");
    expect(props.onChange).toHaveBeenLastCalledWith({ name: "Lab" });
  });

  describe("settings", () => {
    function settingsGroup() {
      return screen.getByRole("group", { name: "Settings" });
    }

    it("shows Vista's values where the workspace sets none, with no label or reset", () => {
      renderPage({ vistaSettings: { ...DEFAULT_SETTINGS, editor: { ...DEFAULT_SETTINGS.editor, minimap: true } } });

      const group = settingsGroup();
      expect(within(group).getByRole("switch", { name: "Minimap" })).toBeChecked();
      expect(within(group).getByRole("spinbutton", { name: "Largest file to open (MB)" })).toHaveValue(10);
      expect(within(group).queryByText("Set for this workspace")).not.toBeInTheDocument();
      expect(within(group).queryByRole("button", { name: /Use Vista's Setting/ })).not.toBeInTheDocument();
    });

    it("shows the workspace's own value, says it is set here, and offers Vista's back", async () => {
      const user = userEvent.setup();
      const props = renderPage({ settings: { editor: { wordWrap: false }, files: { maxOpenSizeMb: 200 } } });

      const group = settingsGroup();
      expect(within(group).getByRole("switch", { name: "Word wrap" })).not.toBeChecked();
      expect(within(group).getAllByText("Set for this workspace")).toHaveLength(2);
      await user.click(within(group).getByRole("button", { name: "Use Vista's Setting for Word wrap" }));

      expect(props.onChange).toHaveBeenCalledWith({ settings: { files: { maxOpenSizeMb: 200 } } });
    });

    it("moves focus to the row's control once Use Vista's Setting removes the workspace's value", async () => {
      const user = userEvent.setup();
      const props = renderPage({ settings: { editor: { wordWrap: false }, files: { frontMatter: "hidden" } } });

      await user.click(within(settingsGroup()).getByRole("button", { name: "Use Vista's Setting for Word wrap" }));
      props.rerender({ settings: { files: { frontMatter: "hidden" } } });
      expect(within(settingsGroup()).getByRole("switch", { name: "Word wrap" })).toHaveFocus();

      await user.click(within(settingsGroup()).getByRole("button", { name: /Use Vista's Setting for Front matter/ }));
      props.rerender({ settings: {} });
      expect(within(settingsGroup()).getByRole("radio", { checked: true })).toHaveFocus();
    });

    it("sets the workspace's value when a row changes, even to Vista's", async () => {
      const user = userEvent.setup();
      const props = renderPage({ settings: { files: { frontMatter: "hidden" } } });

      await user.click(within(settingsGroup()).getByRole("radio", { name: "Properties" }));

      expect(props.onChange).toHaveBeenCalledWith({ settings: { files: { frontMatter: "properties" } } });
    });

    it("shows the size limit in force again once the workspace's value is removed", () => {
      const props = renderPage({ settings: { files: { maxOpenSizeMb: 200 } } });
      const field = within(settingsGroup()).getByRole("spinbutton", { name: "Largest file to open (MB)" });
      expect(field).toHaveValue(200);

      props.rerender({ settings: {} });

      expect(field).toHaveValue(10);
    });

    it("disables the settings while the workspace's details can't be changed", () => {
      renderPage({ lock: "unreadable" });

      expect(within(settingsGroup()).getByRole("switch", { name: "Line numbers" })).toBeDisabled();
    });
  });
});
