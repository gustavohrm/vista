import { EditorView } from "@codemirror/view";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { version as APP_VERSION } from "../package.json";
import { App } from "./app";
import { changelogEntryFor } from "./changelog";
import { resetStartIntro } from "./components/layout/start-screen";
import { inlineParts } from "./domain/changelog";
import { i18n } from "./i18n";
import {
  LEGACY_FOLDER_ID,
  WorkspaceError,
  type AppAdapter,
  type FileStat,
  type WorkspaceCapability,
  type WorkspaceFolder,
  type WorkspaceNode,
} from "./ports";
import type * as WorkspaceSearchModule from "./state/use-workspace-search";
import { createMemoryWorkspace, writtenTexts, type MemoryWorkspace } from "./test-support/memory-workspace";

/**
 * Whether the workspace's search index runs. It reads every file and lists every folder when a
 * workspace opens, which would add to the reads most tests count, so it runs only in the tests of
 * the Search view.
 */
const searchIndex = vi.hoisted(() => ({ isOn: false }));
vi.mock("./state/use-workspace-search", async (importOriginal) => {
  const actual = await importOriginal<typeof WorkspaceSearchModule>();
  return {
    ...actual,
    useWorkspaceSearch: (options: Parameters<typeof actual.useWorkspaceSearch>[0]) =>
      actual.useWorkspaceSearch(searchIndex.isOn ? options : { ...options, folders: [] }),
  };
});

const README_CONTENT = "# Hello Vista\nThis is notes.";
const EDITED_README_CONTENT = `${README_CONTENT}\nNew line`;
const CSV_CONTENT = "Name,Age\nAlice,30\nBob,25";

const ROOT_TREE: WorkspaceNode[] = [
  {
    id: "readme.md",
    name: "readme.md",
    path: "readme.md",
    kind: "file",
    extension: "md",
  },
  {
    id: "data.csv",
    name: "data.csv",
    path: "data.csv",
    kind: "file",
    extension: "csv",
  },
];

const PLAIN_TEXT = "Plain text";

function createMockWorkspaceCapability(overrides?: Partial<WorkspaceCapability>): MemoryWorkspace {
  return createMemoryWorkspace(
    {
      "readme.md": README_CONTENT,
      "data.csv": CSV_CONTENT,
      "docs/a.txt": PLAIN_TEXT,
      "docs/b.txt": PLAIN_TEXT,
      "docs/guide.md": PLAIN_TEXT,
    },
    { tree: ROOT_TREE, overrides },
  );
}

/**
 * Finds a visible toast by its text. Toasts carry no role: the toaster announces them through
 * separate live regions, which repeat the text.
 *
 * @param text - The toast's whole message.
 */
function findToast(text: string) {
  return screen.findByText(text, { selector: ".coden-toast *" });
}

/**
 * Opens the mock folder from the start screen and waits for its tree to appear.
 *
 * @param user - The user-event instance driving the interaction.
 * @param fileShown - A file in the folder, shown once its tree appears.
 */
async function openFolderFromWelcome(user: UserEvent, fileShown = "readme.md") {
  await user.click(await screen.findByRole("button", { name: "Open Folder…" }));
  await screen.findByText(fileShown);
}

/**
 * Opens readme.md, switches it to raw mode, and types an edit so the document is dirty.
 *
 * @param user - The user-event instance driving the interaction.
 * @returns The raw editor of readme.md.
 */
async function makeReadmeDirty(user: UserEvent) {
  await openFolderFromWelcome(user);
  await user.click(screen.getByText("readme.md"));
  await user.click(await screen.findByRole("button", { name: "Raw" }));
  const editor = await screen.findByRole("textbox", { name: /Raw text content of readme\.md/i });
  await appendToRawEditor(user, editor, "\nNew line");
  return editor;
}

/**
 * Opens readme.md in the raw view.
 *
 * @param user - The user-event instance driving the interaction.
 * @returns The raw editor of readme.md.
 */
async function openRawReadme(user: UserEvent) {
  await openFolderFromWelcome(user);
  await user.click(screen.getByText("readme.md"));
  await user.click(await screen.findByRole("button", { name: "Raw" }));
  return screen.findByRole("textbox", { name: "Raw text content of readme.md" });
}

/**
 * Reads the text of a raw editor. CodeMirror edits a contenteditable element, which has no form value.
 *
 * @param editor - The raw editor's textbox element.
 * @returns The editor's document text.
 */
function rawEditorText(editor: HTMLElement): string | undefined {
  return EditorView.findFromDOM(editor)?.state.sliceDoc();
}

/**
 * Types at the end of a raw editor's text. jsdom does no layout, so a click leaves the cursor at the
 * start; the editor's own Ctrl+End binding moves it to the end first.
 *
 * @param user - The user-event instance driving the interaction.
 * @param editor - The raw editor's textbox element.
 * @param text - Text to type, in user-event keyboard syntax.
 */
async function appendToRawEditor(user: UserEvent, editor: HTMLElement, text: string) {
  await user.click(editor);
  await user.keyboard("{Control>}{End}{/Control}");
  await user.keyboard(text);
}

interface StoredFolder {
  folder: WorkspaceFolder;
  files: Record<string, string>;
  /** The tree the folder lists; a flat list of its files when absent. */
  tree?: WorkspaceNode[];
}

/**
 * A capability over several in-memory folders, each answering for its own id, and a stored workspace
 * of them that reopens at startup. `restoreFolder` restores every folder unless overridden.
 */
function createFoldersCapability(folders: readonly StoredFolder[], overrides?: Partial<WorkspaceCapability>) {
  localStorage.setItem(
    "vista.workspaces",
    JSON.stringify({
      version: 1,
      lastWorkspaceId: "w1",
      workspaces: [{ id: "w1", name: "Research", folderIds: folders.map(({ folder }) => folder.id), lastOpenedAt: 1 }],
    }),
  );
  const memory = new Map(folders.map(({ folder, files, tree }) => [folder.id, createMemoryWorkspace(files, { tree })]));
  const of = (folder: WorkspaceFolder): MemoryWorkspace => {
    const found = memory.get(folder.id);
    if (!found) {
      throw new Error(`No folder ${folder.id}`);
    }
    return found;
  };
  const capability: MemoryWorkspace = {
    ...createMemoryWorkspace({}),
    restoreFolder: vi.fn(async (id: string) => {
      const stored = folders.find(({ folder }) => folder.id === id);
      return stored ? { status: "restored" as const, folder: stored.folder } : { status: "none" as const };
    }),
    readTree: vi.fn((folder) => of(folder).readTree(folder)),
    stat: vi.fn((folder, path) => of(folder).stat(folder, path)),
    readFile: vi.fn((folder, path) => of(folder).readFile(folder, path)),
    writeFile: vi.fn((folder, path, bytes, options) => of(folder).writeFile(folder, path, bytes, options)),
    createFile: vi.fn((folder, path) => of(folder).createFile(folder, path)),
    createDirectory: vi.fn((folder, path) => of(folder).createDirectory(folder, path)),
    move: vi.fn((folder, from, to) => of(folder).move(folder, from, to)),
    remove: vi.fn((folder, path) => of(folder).remove(folder, path)),
    ...(overrides as Partial<MemoryWorkspace>),
  };
  return { capability, folder: (id: string) => memory.get(id)! };
}

const NOTES_FOLDER: WorkspaceFolder = { id: "notes", name: "notes", rootPath: "/notes" };
const SOURCES_FOLDER: WorkspaceFolder = { id: "sources", name: "sources", rootPath: "/sources" };

function storedFolders(): StoredFolder[] {
  return [
    { folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } },
    { folder: SOURCES_FOLDER, files: { "a.txt": PLAIN_TEXT, "plan.txt": PLAIN_TEXT } },
  ];
}

function statusBar(): HTMLElement {
  return screen.getByRole("contentinfo", { name: "Status Bar" });
}

/** Finds the path the status bar shows, whose file name is set apart in an element of its own. */
function shownPath(text: string): HTMLElement {
  return within(statusBar()).getByText(
    (_, element) =>
      element?.tagName === "SPAN" &&
      element.firstElementChild !== null &&
      element.textContent === text &&
      // The innermost, not a wrapper around it holding the same text.
      ![...element.children].some((child) => child.textContent === text) &&
      element.closest("[role=tooltip]") === null,
  );
}

function explorerPanel(): HTMLElement {
  return screen.getByRole("navigation", { name: "File Explorer" });
}

/** Waits for the explorer, which appears once a workspace has opened. */
function findExplorerPanel(): Promise<HTMLElement> {
  return screen.findByRole("navigation", { name: "File Explorer" });
}

/** The file rows named `name`, in folder order. */
async function findFileRows(name: string): Promise<HTMLElement[]> {
  return within(await findExplorerPanel()).findAllByRole("button", { name });
}

/**
 * Runs a command from the palette by its title, such as `File: Save All`.
 *
 * @param user - The user-event instance driving the interaction.
 * @param title - The command's category and label, as the palette lists it.
 */
async function runFromPalette(user: UserEvent, title: string) {
  await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
  const pattern = new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
  await user.click(screen.getByRole("option", { name: pattern }));
}

/** The row of a command in Settings → Keyboard Shortcuts, found by the command's name. */
function shortcutRow(container: HTMLElement, name: string): HTMLElement {
  const row = within(container)
    .getAllByRole("listitem")
    .find((item) => item.querySelector(":scope > div > div")?.textContent === name);
  if (!row) {
    throw new Error(`No shortcut row for ${name}`);
  }
  return row;
}

function getTab(name: string): HTMLElement {
  return screen.getByRole("tab", { name: new RegExp(`^${name.replaceAll(".", "\\.")}`) });
}

/** Replaces `matchMedia` with one whose `md` breakpoint the test moves the window across. */
function stubViewport(isWide: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const query = {
    matches: isWide,
    media: "(min-width: 768px)",
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
  };
  const original = window.matchMedia;
  window.matchMedia = (() => query) as unknown as typeof window.matchMedia;
  return {
    setWide(wide: boolean) {
      query.matches = wide;
      for (const listener of listeners) {
        listener({ matches: wide } as MediaQueryListEvent);
      }
    },
    restore() {
      window.matchMedia = original;
    },
  };
}

describe("App", () => {
  describe("workspaces with several folders", () => {
    it("shows a root row for each folder and saves a file to the folder it came from", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      await user.click((await findFileRows("plan.txt"))[0]!);
      await appendToRawEditor(user, await screen.findByRole("textbox", { name: "Raw text content of plan.txt" }), "!");
      await user.keyboard("{Control>}s{/Control}");

      expect(screen.getByRole("button", { name: "Research" })).toHaveAttribute("aria-haspopup", "listbox");
      expect(within(explorerPanel()).getByRole("button", { name: "notes", expanded: true })).toBeInTheDocument();
      expect(within(explorerPanel()).getByRole("button", { name: "sources", expanded: true })).toBeInTheDocument();
      await waitFor(() => expect(folder("sources").textOf("plan.txt")).toBe(`${PLAIN_TEXT}!`));
      expect(folder("notes").textOf("plan.txt")).toBeUndefined();
    });

    it("keeps same-named files of two folders in separate tabs", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      const [notesFile, sourcesFile] = await findFileRows("a.txt");
      await user.click(notesFile!);
      await user.click(sourcesFile!);

      await waitFor(() => expect(screen.getAllByRole("tab", { name: /^a\.txt/ })).toHaveLength(2));
    });

    it("finds the files of every folder with go to, by folder name too", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");

      await user.keyboard("{Control>}p{/Control}");
      await user.keyboard("sources/a");
      const options = screen.getAllByRole("option").map((option) => option.textContent);
      expect(options[0]).toBe("a.txtsources");
      expect(options).not.toContain("a.txtnotes");
      await user.keyboard("{Enter}");

      expect(await screen.findByRole("textbox", { name: "Raw text content of a.txt" })).toBeInTheDocument();
      expect(capability.readFile).toHaveBeenCalledWith(SOURCES_FOLDER, "a.txt");
    });

    it("lists unsaved files with their folder's name when several are about to close", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      const [notesFile, sourcesFile] = await findFileRows("a.txt");
      for (const row of [notesFile!, sourcesFile!]) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- each edit goes to the tab just opened
        await user.click(row);
        // oxlint-disable-next-line eslint/no-await-in-loop -- each edit goes to the tab just opened
        await appendToRawEditor(user, await screen.findByRole("textbox", { name: "Raw text content of a.txt" }), "!");
      }

      await runFromPalette(user, "Tabs: Close All Tabs");

      const dialog = await screen.findByRole("dialog", { name: "Save changes to 2 files?" });
      expect(
        within(dialog)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["notes / a.txt", "sources / a.txt"]);
    });

    it("removes a folder after asking, and leaves its files alone", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await user.click((await findFileRows("plan.txt"))[0]!);
      await screen.findByRole("textbox", { name: "Raw text content of plan.txt" });

      fireEvent.contextMenu(within(explorerPanel()).getByRole("button", { name: "sources" }));
      expect(screen.queryByRole("menuitem", { name: "Rename" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("menuitem", { name: "Remove Folder from Workspace" }));
      const dialog = await screen.findByRole("dialog", { name: 'Remove "sources" from the workspace?' });
      expect(dialog).toHaveTextContent("Your folders and files aren't changed.");
      expect(within(dialog).getByRole("button", { name: "Remove" })).toHaveClass("toast-dialog-btn-error");
      await user.click(within(dialog).getByRole("button", { name: "Remove" }));

      await waitFor(() =>
        expect(within(explorerPanel()).queryByRole("button", { name: "sources" })).not.toBeInTheDocument(),
      );
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[0].folderIds).toEqual(["notes"]);
      expect(capability.forgetFolder).toHaveBeenCalledWith("sources");
      expect(folder("sources").textOf("plan.txt")).toBe(PLAIN_TEXT);
    });

    it("does not offer removing a workspace's only folder", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      fireEvent.contextMenu(within(explorerPanel()).getByRole("button", { name: "My Notes" }));

      expect(screen.getByRole("menuitem", { name: "New File" })).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Remove Folder from Workspace" })).not.toBeInTheDocument();
    });

    it("adds a folder to the workspace and remembers it", async () => {
      const user = userEvent.setup();
      const work: WorkspaceFolder = { id: "work", name: "Work", rootPath: "/work" };
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);
      mockWorkspace.pickFolder.mockResolvedValueOnce(work);

      await user.click(within(explorerPanel()).getByRole("button", { name: "Add Folder to Workspace" }));

      expect(await within(await findExplorerPanel()).findByRole("button", { name: "Work" })).toBeInTheDocument();
      const stored = JSON.parse(localStorage.getItem("vista.workspaces") ?? "null");
      expect(stored.workspaces[0].folderIds).toEqual(["workspace-1", "work"]);
    });

    it("refuses a folder inside one the workspace has, and forgets it", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);
      mockWorkspace.pickFolder.mockResolvedValueOnce({ id: "inner", name: "inner", rootPath: "/notes/inner" });

      await user.click(within(explorerPanel()).getByRole("button", { name: "Add Folder to Workspace" }));

      expect(await findToast('"inner" is already part of this workspace, inside "My Notes".')).toBeInTheDocument();
      expect(within(explorerPanel()).queryByRole("button", { name: "inner" })).not.toBeInTheDocument();
      expect(mockWorkspace.forgetFolder).toHaveBeenCalledWith("inner");
    });

    it("refuses a folder this browser can't remember in a workspace Vista remembers", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);
      mockWorkspace.pickFolder.mockResolvedValueOnce({
        id: "work",
        name: "Work",
        rootPath: "/work",
        accessMode: "fallback",
      });

      await user.click(within(explorerPanel()).getByRole("button", { name: "Add Folder to Workspace" }));

      expect(
        await findToast(
          'This browser can open "Work" only until Vista closes, so it can\'t join a workspace Vista remembers.',
        ),
      ).toBeInTheDocument();
      expect(within(explorerPanel()).queryByRole("button", { name: "Work" })).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[0].folderIds).toEqual([
        "workspace-1",
      ]);
    });

    it("refuses a folder already in the workspace without forgetting it", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);

      await user.click(within(explorerPanel()).getByRole("button", { name: "Add Folder to Workspace" }));

      expect(await findToast('"My Notes" is already part of this workspace.')).toBeInTheDocument();
      expect(mockWorkspace.forgetFolder).not.toHaveBeenCalled();
    });

    it("waits at startup for a folder that needs permission, then offers it on its row", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      const restoreFolder = capability.restoreFolder;
      restoreFolder.mockImplementation(async (id) =>
        id === "notes" ? { status: "restored", folder: NOTES_FOLDER } : { status: "needs-permission", name: "sources" },
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      const entry = await screen.findByRole("button", { name: "Research" });
      expect(entry).toHaveAccessibleDescription(/^Click to allow access/);
      await user.click(entry);
      await user.click(await within(await findExplorerPanel()).findByRole("button", { name: "Allow Access" }));
      expect(within(explorerPanel()).queryByRole("button", { name: "plan.txt" })).not.toBeInTheDocument();
      restoreFolder.mockResolvedValueOnce({ status: "restored", folder: SOURCES_FOLDER });
      await user.click(within(explorerPanel()).getByRole("button", { name: "Allow Access" }));

      expect(await within(await findExplorerPanel()).findByRole("button", { name: "plan.txt" })).toBeInTheDocument();
      expect(restoreFolder).toHaveBeenLastCalledWith("sources", { interactive: true });
    });

    it("opens a workspace whose other folders are gone, marking each missing one", async () => {
      const { capability } = createFoldersCapability(storedFolders());
      capability.restoreFolder.mockImplementation(async (id) =>
        id === "notes" ? { status: "restored", folder: NOTES_FOLDER } : { status: "unavailable", name: "sources" },
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      expect(await within(await findExplorerPanel()).findByText(/This folder can't be found/)).toBeInTheDocument();
      expect(within(explorerPanel()).getByRole("button", { name: "Remove Folder from Workspace" })).toBeInTheDocument();
      expect(within(explorerPanel()).getByRole("button", { name: "a.txt" })).toBeInTheDocument();
    });

    it("tells same-named folders apart by their location on desktop", async () => {
      const { capability } = createFoldersCapability([
        { folder: { id: "a", name: "notes", rootPath: "/home/a/notes" }, files: {} },
        { folder: { id: "b", name: "notes", rootPath: "/home/b/notes" }, files: {} },
      ]);
      render(<App adapter={{ platform: "native", workspace: capability }} />);

      expect(await within(await findExplorerPanel()).findByText("/home/a")).toBeInTheDocument();
      expect(within(explorerPanel()).getByText("/home/b")).toBeInTheDocument();
    });
  });

  it.each(["web", "native"] as const)("renders the start screen for the %s host", async (platform) => {
    const adapter: AppAdapter = {
      platform,
      workspace: createMockWorkspaceCapability(),
    };

    const { container } = render(<App adapter={adapter} />);

    await screen.findByRole("button", { name: "Open Folder…" });
    expect(within(screen.getByRole("main")).getByRole("heading", { name: "Vista" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("data-platform", platform);
    expect(container.firstChild).toHaveAttribute("data-platform", platform);
  });

  it("opens folder, displays files, and switches between raw and enriched view for markdown", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = {
      platform: "web",
      workspace: mockWorkspace,
    };

    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);

    expect(mockWorkspace.pickFolder).toHaveBeenCalled();
    expect(screen.getByText("data.csv")).toBeInTheDocument();

    // Select readme.md
    await user.click(screen.getByText("readme.md"));

    // By default markdown opens in enriched view
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Hello Vista" })).toBeVisible();
    });

    // Toggle to raw view
    const rawBtn = screen.getByRole("button", { name: "Raw" });
    await user.click(rawBtn);

    const editor = screen.getByRole("textbox", { name: /Raw text content of readme\.md/i });
    expect(rawEditorText(editor)).toBe(README_CONTENT);

    // Edit content to trigger dirty state
    await appendToRawEditor(user, editor, "\nNew line");

    await user.keyboard("{Control>}s{/Control}");
    expect(writtenTexts(mockWorkspace, "readme.md")).toEqual([EDITED_README_CONTENT]);
  });

  it("loads and edits CSV file in enriched table view", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = {
      platform: "web",
      workspace: mockWorkspace,
    };

    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);

    // Click data.csv
    await user.click(screen.getByText("data.csv"));

    // A CSV file opens in the table.
    expect(screen.getByRole("button", { name: "Table" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => {
      expect(screen.getByRole("columnheader", { name: "Name" })).toBeVisible();
      expect(screen.getByRole("gridcell", { name: "Alice" })).toBeVisible();
    });

    // Typing on the active cell replaces its value, and saving while it is edited writes the value first.
    await user.click(screen.getByRole("gridcell", { name: "Alice" }));
    await user.keyboard("Alicia");
    await user.keyboard("{Control>}s{/Control}");

    // The file's LF line breaks survive the table's rewrite.
    expect(writtenTexts(mockWorkspace, "data.csv")).toEqual(["Name,Age\nAlicia,30\nBob,25"]);
  });

  describe("an image pasted into a note", () => {
    const pasteImage = (file: File) => {
      const editable = document.querySelector<HTMLElement>(".ProseMirror")!;
      fireEvent.paste(editable, {
        clipboardData: { types: ["Files"], files: [file], items: [], getData: () => "" },
      });
    };
    const png = (bytes = 4, name = "photo.png") => new File([new Uint8Array(bytes)], name, { type: "image/png" });
    const MB = 1024 * 1024;

    beforeEach(() => {
      // The image inserted is shown from its bytes, which jsdom can't make a URL for.
      const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:image");
      const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      return () => {
        createObjectURL.mockRestore();
        revokeObjectURL.mockRestore();
      };
    });

    async function openTrip(workspace: MemoryWorkspace) {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace }} />);
      await openFolderFromWelcome(user, "trip.md");
      await user.click(screen.getByText("trip.md"));
      await screen.findByText("Day one");
      return user;
    }

    it("is saved in assets beside the note at once, while the note waits for Save", async () => {
      const mockWorkspace = createMemoryWorkspace({ "trip.md": "Day one\n" });
      const user = await openTrip(mockWorkspace);

      pasteImage(png());

      expect(await screen.findByText("trip-1.png")).toBeInTheDocument();
      expect(mockWorkspace.writeFile).toHaveBeenCalledWith(expect.anything(), "assets/trip-1.png", expect.anything());
      expect(writtenTexts(mockWorkspace, "trip.md")).toEqual([]);
      await waitFor(() => expect(getTab("trip.md")).toHaveTextContent("(unsaved)"));
      await user.keyboard("{Control>}s{/Control}");
      await waitFor(() => expect(writtenTexts(mockWorkspace, "trip.md")).toEqual(["![](assets/trip-1.png)Day one\n"]));
    });

    it("is refused with a toast naming it when it isn't a PNG, JPEG, GIF, WebP, or SVG image", async () => {
      const mockWorkspace = createMemoryWorkspace({ "trip.md": "Day one\n" });
      await openTrip(mockWorkspace);

      pasteImage(new File(["%PDF"], "ticket.pdf", { type: "application/pdf" }));

      expect(
        await findToast(
          '"ticket.pdf" isn\'t an image. Only PNG, JPEG, GIF, WebP, and SVG images can be added to a note.',
        ),
      ).toBeInTheDocument();
      expect(mockWorkspace.createFile).not.toHaveBeenCalled();
    });

    it("is refused with a toast giving the limit when it is over Largest file to open", async () => {
      const mockWorkspace = createMemoryWorkspace({ "trip.md": "Day one\n" });
      await openTrip(mockWorkspace);

      pasteImage(png(10 * MB + 1));

      expect(
        await findToast(
          '"photo.png" is over the 10 MB limit, so it wasn\'t added. You can raise the limit in Settings.',
        ),
      ).toBeInTheDocument();
      expect(mockWorkspace.createFile).not.toHaveBeenCalled();
    });

    it("is refused with a toast in a folder opened in the web's fallback mode", async () => {
      const mockWorkspace = createMemoryWorkspace({ "trip.md": "Day one\n" });
      vi.mocked(mockWorkspace.pickFolder).mockResolvedValue({
        id: "f1",
        name: "My Notes",
        rootPath: "/",
        accessMode: "fallback",
      });
      await openTrip(mockWorkspace);

      pasteImage(png());

      expect(
        await findToast(
          "Images can't be added to notes in this folder, because this browser opened it in a mode that can't create files.",
        ),
      ).toBeInTheDocument();
      expect(mockWorkspace.createFile).not.toHaveBeenCalled();
    });

    it("is refused with a toast when the note was deleted on disk", async () => {
      const mockWorkspace = createMemoryWorkspace({ "trip.md": "Day one\n" });
      await openTrip(mockWorkspace);
      mockWorkspace.deleteExternally("trip.md");
      fireEvent.focus(window);
      expect(await within(statusBar()).findByText("Deleted on disk")).toBeInTheDocument();

      pasteImage(png());

      expect(
        await findToast('"trip.md" isn\'t saved in its folder, so the image has nowhere to go. Save the note first.'),
      ).toBeInTheDocument();
      expect(mockWorkspace.createFile).not.toHaveBeenCalled();
    });
  });

  describe("a table another view showed in place of", () => {
    async function openFilteredTable() {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));
      await user.click(await screen.findByRole("gridcell", { name: "Alice" }));
      await runFromPalette(user, "Table: Sort Z to A");
      await runFromPalette(user, "Table: Filter");
      await user.type(await screen.findByRole("searchbox", { name: "Contains" }), "bob");
      await user.keyboard("{Escape}");
      expect(await screen.findByText("1 of 2 rows")).toBeInTheDocument();
      return user;
    }

    it("keeps its filters and undo history when its tab shows again", async () => {
      const user = await openFilteredTable();

      await user.click(screen.getByText("readme.md"));
      await waitFor(() => expect(screen.queryByRole("grid")).not.toBeInTheDocument());
      await user.click(getTab("data.csv"));

      expect(await screen.findByText("1 of 2 rows")).toBeInTheDocument();
      expect(screen.queryByRole("gridcell", { name: "Alice" })).not.toBeInTheDocument();
      await runFromPalette(user, "Table: Clear All Filters");
      const names = () => screen.getAllByRole("gridcell").map((cell) => cell.textContent);
      expect(names().slice(0, 1)).toEqual(["Bob"]);
      act(() => screen.getByRole("grid").focus());
      await user.keyboard("{Control>}z{/Control}");
      expect(names().slice(0, 1)).toEqual(["Alice"]);
    });

    it("keeps its filters, and not its history, after an edit in the raw view", async () => {
      const user = await openFilteredTable();
      const actions = screen.getByRole("group", { name: "Document actions" });

      await user.click(within(actions).getByRole("button", { name: "Raw" }));
      await appendToRawEditor(
        user,
        await screen.findByRole("textbox", { name: /Raw text content of data\.csv/ }),
        "{Enter}Bobby,1",
      );
      await user.click(within(actions).getByRole("button", { name: "Table" }));

      expect(await screen.findByText("2 of 3 rows")).toBeInTheDocument();
      expect(screen.getByRole("gridcell", { name: "Bobby" })).toBeInTheDocument();
      act(() => screen.getByRole("grid").focus());
      await user.keyboard("{Control>}z{/Control}");
      expect(screen.getByRole("gridcell", { name: "Bobby" })).toBeInTheDocument();
    });

    it("starts afresh once its tab was closed", async () => {
      const user = await openFilteredTable();

      await runFromPalette(user, "Tabs: Close Tab");
      await user.click(await screen.findByRole("button", { name: "Don't Save" }));
      await waitFor(() => expect(screen.queryByRole("grid")).not.toBeInTheDocument());
      await user.click(screen.getByText("data.csv"));

      expect(await screen.findByRole("gridcell", { name: "Alice" })).toBeInTheDocument();
      expect(screen.queryByText(/of 2 rows/)).not.toBeInTheDocument();
    });
  });

  it("runs the Table commands on the table shown, and says in the status bar what a filter hides", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
    await openFolderFromWelcome(user);
    await user.click(screen.getByText("data.csv"));
    await user.click(await screen.findByRole("gridcell", { name: "Alice" }));

    await runFromPalette(user, "Table: Sort Z to A");
    await runFromPalette(user, "Table: Align Right");
    await user.keyboard("{Control>}s{/Control}");
    expect(writtenTexts(mockWorkspace, "data.csv")).toEqual(["Name,Age\nBob,25\nAlice,30"]);
    expect(JSON.parse(localStorage.getItem("vista.tables") ?? "null").files).toHaveProperty(["workspace-1/data.csv"]);

    await runFromPalette(user, "Table: Filter");
    await user.click(
      within(screen.getByRole("dialog", { name: "Filter Name" })).getByRole("checkbox", { name: "Bob" }),
    );
    const statusBar = screen.getByRole("contentinfo", { name: "Status Bar" });
    expect(within(statusBar).getByText("1 of 2 rows")).toBeInTheDocument();

    // In the raw view the Table commands are off.
    await user.click(screen.getByRole("button", { name: "Raw" }));
    expect(within(statusBar).queryByText("1 of 2 rows")).not.toBeInTheDocument();
    await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
    expect(screen.getByRole("option", { name: /^Table: Sort A to Z/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("saves an edited property with the rest of the note as it was", async () => {
    const user = userEvent.setup();
    const note = "---\r\ntitle: Trip\r\n# kept\r\ndraft: true\r\n---\r\n\r\n+ pack  \r\n";
    const mockWorkspace = createMemoryWorkspace({ "trip.md": note });
    render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
    await openFolderFromWelcome(user, "trip.md");
    await user.click(screen.getByText("trip.md"));

    await user.click(await screen.findByRole("checkbox", { name: "Value of draft" }));
    await user.keyboard("{Control>}s{/Control}");

    expect(writtenTexts(mockWorkspace, "trip.md")).toEqual([
      "---\r\ntitle: Trip\r\n# kept\r\ndraft: false\r\n---\r\n\r\n+ pack  \r\n",
    ]);
  });

  it("asks before closing a note whose property is being typed", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMemoryWorkspace({ "trip.md": "---\ntitle: Trip\n---\n\nNotes\n" });
    render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
    await openFolderFromWelcome(user, "trip.md");
    await user.click(screen.getByText("trip.md"));

    await user.type(await screen.findByRole("textbox", { name: "Value of title" }), " to Lisbon");
    await user.keyboard("{Alt>}w{/Alt}");

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(getTab("trip.md")).toBeInTheDocument();
  });

  it("switches a note to the raw view from front matter the properties can't edit", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMemoryWorkspace({ "trip.md": "---\nplace:\n  city: Lisbon\n---\nNotes" });
    render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
    await openFolderFromWelcome(user, "trip.md");
    await user.click(screen.getByText("trip.md"));

    await user.click(await screen.findByRole("button", { name: "Edit in Raw" }));

    expect(await screen.findByRole("textbox", { name: "Raw text content of trip.md" })).toBeVisible();
  });

  it("shows an error toast when opening a folder fails for a reason other than user cancellation", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability({
      pickFolder: vi
        .fn()
        .mockRejectedValue(new WorkspaceError("permission-denied", "Permission to read this folder was not granted.")),
    });
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };

    render(<App adapter={adapter} />);

    await user.click(await screen.findByRole("button", { name: "Open Folder…" }));

    expect(
      await findToast(
        "Couldn't open the selected folder. Vista isn't allowed to use this folder. Open the folder again and allow access when asked.",
      ),
    ).toBeInTheDocument();
  });

  it("shows no error toast when the user cancels the folder picker", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability({
      pickFolder: vi.fn().mockResolvedValue(null),
    });
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };

    render(<App adapter={adapter} />);

    await user.click(await screen.findByRole("button", { name: "Open Folder…" }));

    await waitFor(() => expect(mockWorkspace.pickFolder).toHaveBeenCalled());
    expect(document.querySelector(".coden-toast")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Folder…" })).toBeInTheDocument();
  });

  it("shows an info toast when a folder is opened through the fallback (non-direct) access mode", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability({
      pickFolder: vi.fn().mockResolvedValue({
        id: "workspace-1",
        name: "My Notes",
        rootPath: "/notes",
        accessMode: "fallback",
      }),
    });
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };

    render(<App adapter={adapter} />);

    await user.click(await screen.findByRole("button", { name: "Open Folder…" }));

    expect(
      await findToast("This browser can't write files directly, so saving will download a copy instead."),
    ).toBeInTheDocument();
  });

  it("shows an error toast when saving a file fails", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability({
      writeFile: vi.fn().mockRejectedValue(new Error("Write access was denied.")),
    });
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };

    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);
    await user.click(screen.getByText("readme.md"));
    await user.click(screen.getByRole("button", { name: "Raw" }));

    const editor = await screen.findByRole("textbox", { name: /Raw text content of readme\.md/i });
    await appendToRawEditor(user, editor, "!");
    await user.keyboard("{Control>}s{/Control}");

    expect(
      await findToast(
        "Couldn't save readme.md. Something unexpected went wrong. Try again, and if it keeps happening, restart Vista.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Write access was denied/)).not.toBeInTheDocument();
  });

  it("toggles the mobile explorer drawer open and closed", async () => {
    const user = userEvent.setup();
    const adapter: AppAdapter = { platform: "web", workspace: createMockWorkspaceCapability() };

    render(<App adapter={adapter} />);
    // Opening a folder opens the drawer, so its files are the next thing a phone user sees.
    await openFolderFromWelcome(user);

    await user.click(screen.getByRole("button", { name: "Close explorer" }));
    const toggleBtn = screen.getByRole("button", { name: "Open explorer" });
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(toggleBtn);

    expect(screen.getByRole("button", { name: "Close explorer" })).toHaveAttribute("aria-pressed", "true");
  });

  it("closes the explorer as the window narrows past md, and restores it as it widens again", async () => {
    const viewport = stubViewport(true);
    try {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      expect(screen.getByRole("button", { name: "Close explorer" })).toBeInTheDocument();

      // Narrowing turns the open column into a drawer, which would cover the document.
      act(() => viewport.setWide(false));
      expect(screen.getByRole("button", { name: "Open explorer" })).toBeInTheDocument();

      act(() => viewport.setWide(true));
      expect(screen.getByRole("button", { name: "Close explorer" })).toBeInTheDocument();

      // A column the user closed stays closed, whatever the drawer did while the window was narrow.
      await user.click(screen.getByRole("button", { name: "Close explorer" }));
      act(() => viewport.setWide(false));
      await user.click(screen.getByRole("button", { name: "Open explorer" }));
      act(() => viewport.setWide(true));
      expect(screen.getByRole("button", { name: "Open explorer" })).toBeInTheDocument();
    } finally {
      viewport.restore();
    }
  });

  it("closes the mobile explorer drawer after selecting a file", async () => {
    const viewport = stubViewport(false);
    try {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };

      render(<App adapter={adapter} />);

      await openFolderFromWelcome(user);
      expect(screen.getByRole("button", { name: "Close explorer" })).toBeInTheDocument();

      await user.click(screen.getByText("readme.md"));

      expect(screen.getByRole("button", { name: "Open explorer" })).toBeInTheDocument();
    } finally {
      viewport.restore();
    }
  });

  it("keeps a closed explorer out of the tab order, since it is only slid out of view", async () => {
    const user = userEvent.setup();
    render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
    await openFolderFromWelcome(user);
    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    expect(explorer).not.toHaveAttribute("inert");

    await user.click(screen.getByRole("button", { name: "Close explorer" }));

    expect(explorer).toHaveAttribute("inert");
  });

  it("creates a new file via the root context menu and refreshes the tree", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    const { container } = render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);

    const treeArea = container.querySelector(".overflow-y-auto");
    expect(treeArea).not.toBeNull();
    fireEvent.contextMenu(treeArea!);

    await user.click(screen.getByRole("menuitem", { name: "New File" }));
    await user.type(screen.getByRole("textbox", { name: "Entry name" }), "todo.md{Enter}");

    expect(mockWorkspace.createFile).toHaveBeenCalledWith(expect.objectContaining({ id: "workspace-1" }), "todo.md");
    await waitFor(() => expect(mockWorkspace.readTree).toHaveBeenCalledTimes(2));
  });

  it("shows an error toast and keeps the tree unchanged when create fails", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability({
      createFile: vi.fn().mockRejectedValue(new WorkspaceError("already-exists", '"todo.md" already exists.')),
    });
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    const { container } = render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);

    const treeArea = container.querySelector(".overflow-y-auto");
    fireEvent.contextMenu(treeArea!);
    await user.click(screen.getByRole("menuitem", { name: "New File" }));
    await user.type(screen.getByRole("textbox", { name: "Entry name" }), "todo.md{Enter}");

    expect(
      await findToast(`Couldn't create "todo.md". Something with that name is already there. Choose another name.`),
    ).toBeInTheDocument();
  });

  it("renames the active file and updates the open editor's path without a reload", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);
    await user.click(screen.getByText("readme.md"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Hello Vista" })).toBeVisible());

    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    fireEvent.contextMenu(within(explorer).getByText("readme.md"));
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    const input = screen.getByRole("textbox", { name: "Entry name" });
    await user.clear(input);
    await user.type(input, "guide.md{Enter}");

    expect(mockWorkspace.move).toHaveBeenCalledWith(
      expect.objectContaining({ id: "workspace-1" }),
      "readme.md",
      "guide.md",
    );
    // The mocked readTree always returns the same static list, so this verifies the
    // in-place document path update rather than a refreshed tree from disk.
    await waitFor(() => expect(getTab("guide.md")).toBeInTheDocument());
    expect(shownPath("My Notes / guide.md")).toBeInTheDocument();
  });

  it.each([
    ["Escape", "{Escape}"],
    ["Enter", "{Enter}"],
  ])("leaves a file as it was when %s ends a rename with the name unchanged", async (_, key) => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);
    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    fireEvent.contextMenu(within(explorer).getByText("readme.md"));
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    await user.keyboard(key);

    expect(screen.queryByRole("textbox", { name: "Entry name" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockWorkspace.move).not.toHaveBeenCalled();
    expect(within(explorer).getByText("readme.md")).toBeInTheDocument();
  });

  it("renames a file selected in the explorer with F2", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);
    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    within(explorer).getByRole("button", { name: "readme.md" }).focus();
    await user.keyboard("{F2}");
    const input = screen.getByRole("textbox", { name: "Entry name" });
    expect(input).toHaveValue("readme.md");
    await user.clear(input);
    await user.type(input, "guide.md{Enter}");

    expect(mockWorkspace.move).toHaveBeenCalledWith(
      expect.objectContaining({ id: "workspace-1" }),
      "readme.md",
      "guide.md",
    );
  });

  it("renames a file with a double-click on its row, after opening it", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

    await openFolderFromWelcome(user);
    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    await user.dblClick(within(explorer).getByRole("button", { name: "readme.md" }));
    const input = screen.getByRole("textbox", { name: "Entry name" });
    expect(input).toHaveValue("readme.md");
    expect(getTab("readme.md")).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "guide.md{Enter}");

    expect(mockWorkspace.move).toHaveBeenCalledWith(
      expect.objectContaining({ id: "workspace-1" }),
      "readme.md",
      "guide.md",
    );
  });

  it("renames a folder with a double-click, opening it once rather than twice", async () => {
    const user = userEvent.setup();
    const readTree = vi
      .fn()
      .mockResolvedValue([{ id: "docs", name: "docs", path: "docs", kind: "directory", children: [] }, ...ROOT_TREE]);
    render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability({ readTree }) }} />);

    await openFolderFromWelcome(user);
    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    const folder = within(explorer).getByRole("button", { name: "docs" });
    expect(folder).toHaveAttribute("aria-expanded", "false");
    await user.dblClick(folder);

    expect(screen.getByRole("textbox", { name: "Entry name" })).toHaveValue("docs");
    await user.keyboard("{Escape}");
    expect(within(explorer).getByRole("button", { name: "docs" })).toHaveAttribute("aria-expanded", "true");
  });

  it("leaves a root row's name alone on a double-click", async () => {
    const user = userEvent.setup();
    render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);

    await openFolderFromWelcome(user);
    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    await user.dblClick(within(explorer).getByRole("button", { name: "My Notes" }));

    expect(screen.queryByRole("textbox", { name: "Entry name" })).not.toBeInTheDocument();
  });

  it("asks before deleting a file selected in the explorer with Delete", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);
    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    within(explorer).getByRole("button", { name: "readme.md" }).focus();
    await user.keyboard("{Delete}");

    expect(await screen.findByRole("dialog", { name: 'Delete "readme.md"?' })).toBeInTheDocument();
    expect(mockWorkspace.remove).not.toHaveBeenCalled();
  });

  it("asks for confirmation before deleting a file and deletes it when confirmed", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);
    await user.click(screen.getByText("readme.md"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Hello Vista" })).toBeVisible());

    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    fireEvent.contextMenu(within(explorer).getByText("readme.md"));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));

    const dialog = await screen.findByRole("dialog", { name: 'Delete "readme.md"?' });
    expect(within(dialog).getByText("This file will be permanently deleted.")).toBeInTheDocument();
    expect(mockWorkspace.remove).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(mockWorkspace.remove).toHaveBeenCalledWith(expect.objectContaining({ id: "workspace-1" }), "readme.md");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Hello Vista" })).not.toBeInTheDocument());
    expect(await screen.findByText('"readme.md" was deleted.')).toBeInTheDocument();
  });

  it("keeps a file when its delete confirmation is cancelled", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability();
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    render(<App adapter={adapter} />);

    await openFolderFromWelcome(user);
    await user.click(screen.getByText("readme.md"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Hello Vista" })).toBeVisible());

    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    fireEvent.contextMenu(within(explorer).getByText("readme.md"));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: 'Delete "readme.md"?' });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockWorkspace.remove).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Hello Vista" })).toBeVisible();
  });

  it("describes a folder's deletion as recursive in its confirmation", async () => {
    const user = userEvent.setup();
    const mockWorkspace = createMockWorkspaceCapability({
      readTree: vi
        .fn()
        .mockResolvedValue([{ id: "notes", name: "notes", path: "notes", kind: "directory", children: [] }]),
    });
    const adapter: AppAdapter = { platform: "web", workspace: mockWorkspace };
    render(<App adapter={adapter} />);

    await user.click(await screen.findByRole("button", { name: "Open Folder…" }));
    await screen.findByText("notes");
    const explorer = screen.getByRole("navigation", { name: "File Explorer" });
    fireEvent.contextMenu(within(explorer).getByText("notes"));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));

    const dialog = await screen.findByRole("dialog", { name: 'Delete "notes"?' });
    expect(
      within(dialog).getByText("This folder and everything in it will be permanently deleted."),
    ).toBeInTheDocument();
  });

  describe("rail", () => {
    it("shows neither the rail nor the explorer while no workspace is open", async () => {
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      expect(screen.queryByRole("navigation", { name: "Activity bar" })).not.toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "File Explorer" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /explorer$/ })).not.toBeInTheDocument();
    });

    it("goes to the explorer from its Explorer button, which never hides it and stays marked while it is collapsed", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const rail = screen.getByRole("navigation", { name: "Activity bar" });
      const explorer = within(rail).getByRole("button", { name: "Explorer" });
      expect(explorer).toHaveAttribute("aria-current", "true");

      await user.click(explorer);
      expect(explorer).toHaveAttribute("aria-current", "true");
      expect(explorerPanel()).not.toHaveAttribute("inert");

      // The rail marks what the frame shows, the workspace's files, whether or not the panel shows.
      await user.click(screen.getByRole("button", { name: "Toggle Explorer" }));
      expect(explorer).toHaveAttribute("aria-current", "true");
      expect(explorerPanel()).toHaveAttribute("inert");

      await user.click(explorer);
      expect(explorer).toHaveAttribute("aria-current", "true");
      expect(explorerPanel()).not.toHaveAttribute("inert");
      expect(screen.getByRole("button", { name: "Toggle Explorer" })).toHaveAttribute("aria-pressed", "true");
    });

    it("drops a drag's unsaved width when the explorer closes before the pointer is released", async () => {
      const user = userEvent.setup();
      // jsdom has no pointer capture, which the drag uses.
      const { setPointerCapture } = HTMLElement.prototype;
      HTMLElement.prototype.setPointerCapture = vi.fn();
      try {
        render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
        await openFolderFromWelcome(user);
        const handle = screen.getByRole("separator", { name: "Resize Explorer" });
        fireEvent.pointerDown(handle, { button: 0, clientX: 256, pointerId: 1 });
        fireEvent.pointerMove(handle, { clientX: 320, pointerId: 1 });
        expect(explorerPanel().style.getPropertyValue("--explorer-width")).toBe("min(320px, 40vw)");

        fireEvent.click(screen.getByRole("button", { name: "Toggle Explorer" }));
        fireEvent.click(screen.getByRole("button", { name: "Toggle Explorer" }));
        expect(explorerPanel().style.getPropertyValue("--explorer-width")).toBe("min(256px, 40vw)");
      } finally {
        HTMLElement.prototype.setPointerCapture = setPointerCapture;
      }
    });

    it("puts Settings in the explorer's place, and brings the explorer back as Settings closes", async () => {
      const viewport = stubViewport(true);
      try {
        const user = userEvent.setup();
        render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
        await openFolderFromWelcome(user);
        const rail = screen.getByRole("navigation", { name: "Activity bar" });
        const explorer = within(rail).getByRole("button", { name: "Explorer" });
        const settings = within(rail).getByRole("button", { name: "Settings" });

        await user.click(settings);

        expect(explorer).not.toHaveAttribute("aria-current");
        expect(explorerPanel()).toHaveAttribute("inert");
        expect(screen.getByRole("button", { name: "Toggle Explorer" })).toHaveAttribute("aria-disabled", "true");

        // Closing Settings from its own button brings the explorer back as it was.
        await user.click(settings);
        expect(explorer).toHaveAttribute("aria-current", "true");
        expect(explorerPanel()).not.toHaveAttribute("inert");

        await user.click(settings);
        await user.click(explorer);

        expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
        expect(explorer).toHaveAttribute("aria-current", "true");
        expect(explorerPanel()).not.toHaveAttribute("inert");
      } finally {
        viewport.restore();
      }
    });

    it("toggles the status bar from the title bar, only while there is a document for it", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const toggle = screen.getByRole("button", { name: "Toggle Status Bar" });
      expect(toggle).toHaveAttribute("aria-disabled", "true");
      await user.click(toggle);

      await user.click(screen.getByText("readme.md"));
      expect(await screen.findByRole("contentinfo", { name: "Status Bar" })).toBeInTheDocument();
      expect(toggle).toHaveAttribute("aria-pressed", "true");
      expect(toggle).not.toHaveAttribute("aria-disabled");

      await user.click(toggle);
      expect(toggle).toHaveAttribute("aria-pressed", "false");
      await waitFor(() => expect(screen.queryByRole("contentinfo", { name: "Status Bar" })).not.toBeInTheDocument());

      await user.click(toggle);
      expect(statusBar()).toBeInTheDocument();
    });

    it("shows Graph as coming soon, doing nothing when chosen", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const rail = screen.getByRole("navigation", { name: "Activity bar" });

      const graph = within(rail).getByRole("button", { name: "Graph" });
      expect(graph).toHaveAttribute("aria-disabled", "true");
      expect(graph).toHaveAccessibleDescription("Coming soon");
      await user.click(graph);

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "File Explorer" })).toBeInTheDocument();
    });

    it("opens Settings from the gear, in the rail and at the top of the drawer", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.click(
        within(screen.getByRole("navigation", { name: "Activity bar" })).getByRole("button", { name: "Settings" }),
      );
      expect(screen.getByRole("region", { name: "Settings" })).toBeInTheDocument();
      expect(
        within(screen.getByRole("navigation", { name: "Activity bar" })).getByRole("button", { name: "Settings" }),
      ).toHaveAttribute("aria-pressed", "true");
      await user.click(
        within(screen.getByRole("navigation", { name: "Activity bar" })).getByRole("button", { name: "Settings" }),
      );
      expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();

      const drawer = screen.getByRole("navigation", { name: "File Explorer" });
      expect(within(drawer).getByRole("button", { name: "Search" })).not.toHaveAttribute("aria-disabled");
      expect(within(drawer).getByRole("button", { name: "Graph" })).toHaveAttribute("aria-disabled", "true");
      await user.click(within(drawer).getByRole("button", { name: "Settings" }));
      expect(screen.getByRole("region", { name: "Settings" })).toBeInTheDocument();
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
    });
  });

  describe("search", () => {
    beforeEach(() => {
      searchIndex.isOn = true;
    });
    afterEach(() => {
      searchIndex.isOn = false;
    });

    async function searchFor(user: UserEvent, text: string) {
      await user.click(
        within(screen.getByRole("navigation", { name: "Activity bar" })).getByRole("button", { name: "Search" }),
      );
      const field = screen.getByRole("textbox", { name: "Search files" });
      await user.type(field, `${text}{Enter}`);
      return field;
    }

    it("shows the Search view in the explorer's column, and Explorer goes back to the tree", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const rail = screen.getByRole("navigation", { name: "Activity bar" });

      await user.click(within(rail).getByRole("button", { name: "Search" }));
      expect(screen.getByRole("textbox", { name: "Search files" })).toHaveFocus();
      expect(within(rail).getByRole("button", { name: "Search" })).toHaveAttribute("aria-current", "true");
      expect(screen.queryByText("readme.md")).not.toBeVisible();

      await user.click(within(rail).getByRole("button", { name: "Explorer" }));
      expect(screen.getByText("readme.md")).toBeVisible();
      expect(within(rail).getByRole("button", { name: "Explorer" })).toHaveAttribute("aria-current", "true");
    });

    it("finds text in the workspace's files and opens a match in the raw view with it selected", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await searchFor(user, "notes");
      const results = screen.getByRole("tree", { name: "Results" });
      expect(await within(results).findByRole("treeitem", { name: /readme\.md/ })).toBeInTheDocument();
      expect(screen.getByText("1 result in 1 file")).toBeInTheDocument();

      await user.click(within(results).getByRole("treeitem", { name: /This is notes\./ }));

      const editor = await screen.findByRole("textbox", { name: "Raw text content of readme.md" });
      await waitFor(() => {
        const state = EditorView.findFromDOM(editor)?.state;
        expect(state?.sliceDoc(state.selection.main.from, state.selection.main.to)).toBe("notes");
      });
    });

    it("opens each file of the results selected with Ctrl+click in a tab with Enter", async () => {
      const user = userEvent.setup();
      const workspace = createMemoryWorkspace({
        "readme.md": "Hello",
        "a.md": "zinnia",
        "b.md": "zinnia",
        "c.md": "zinnia",
      });
      render(<App adapter={{ platform: "web", workspace }} />);
      await openFolderFromWelcome(user);

      await searchFor(user, "zinnia");
      const results = screen.getByRole("tree", { name: "Results" });
      await user.keyboard("{Control>}");
      await user.click(await within(results).findByRole("treeitem", { name: /^a\.md/ }));
      await user.click(within(results).getByRole("treeitem", { name: /^c\.md/ }));
      await user.keyboard("{/Control}");
      expect(screen.queryAllByRole("tab")).toHaveLength(0);

      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["a.md", "c.md"]));
    });

    it("asks before opening more than 20 results' files in tabs", async () => {
      const user = userEvent.setup();
      const files = Object.fromEntries(
        Array.from({ length: 21 }, (_, index) => [`n${String(index + 1).padStart(2, "0")}.md`, "zinnia"]),
      );
      const workspace = createMemoryWorkspace({ ...files, "readme.md": "Hello" });
      render(<App adapter={{ platform: "web", workspace }} />);
      await openFolderFromWelcome(user);

      await searchFor(user, "zinnia");
      const results = screen.getByRole("tree", { name: "Results" });
      await user.click(await within(results).findByRole("treeitem", { name: /^n01\.md/ }));
      await user.keyboard("{Shift>}");
      await user.click(within(results).getByRole("treeitem", { name: /^n21\.md/ }));
      await user.keyboard("{/Shift}{Enter}");
      const dialog = await screen.findByRole("dialog");
      expect(dialog).toHaveTextContent("Open 21 files in tabs?");
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      // Only the file the first click chose is open.
      expect(screen.getAllByRole("tab")).toHaveLength(1);

      await user.keyboard("{Enter}");
      await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Open" }));
      await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(21));
    });

    it("finds a file Vista creates as soon as it exists", async () => {
      const user = userEvent.setup();
      const { container } = render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await searchFor(user, "todo");
      expect(await screen.findByText("No results")).toBeInTheDocument();

      await user.click(
        within(screen.getByRole("navigation", { name: "Activity bar" })).getByRole("button", { name: "Explorer" }),
      );
      fireEvent.contextMenu(container.querySelector(".overflow-y-auto")!);
      await user.click(screen.getByRole("menuitem", { name: "New File" }));
      await user.type(screen.getByRole("textbox", { name: "Entry name" }), "todo.md{Enter}");

      const results = screen.getByRole("tree", { name: "Results", hidden: true });
      expect(await within(results).findByRole("treeitem", { name: /^todo\.md/, hidden: true })).toBeInTheDocument();
    });

    it("goes back to the tree to name a new file asked for while Search shows", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const rail = screen.getByRole("navigation", { name: "Activity bar" });
      await user.click(within(rail).getByRole("button", { name: "Search" }));

      await runFromPalette(user, "File: New File");

      expect(await screen.findByRole("textbox", { name: "Entry name" })).toBeVisible();
      expect(within(rail).getByRole("button", { name: "Explorer" })).toHaveAttribute("aria-current", "true");
    });

    it("searches with Find in Files, taking the editor's selection on one line", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await openRawReadme(user);
      // The editor's selection, as the browser holds it: the first line, "# Hello Vista".
      const line = editor.querySelector(".cm-line")!;
      const range = document.createRange();
      range.selectNodeContents(line);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);

      await user.keyboard("{Control>}{Shift>}f{/Shift}{/Control}");

      const field = screen.getByRole("textbox", { name: "Search files" });
      expect(field).toHaveValue("# Hello Vista");
      expect(field).toHaveFocus();
      const results = screen.getByRole("tree", { name: "Results" });
      expect(await within(results).findByRole("treeitem", { name: /readme\.md/ })).toBeInTheDocument();
    });

    it("replaces across files with Replace in Files, after asking, and the open tab follows", async () => {
      const user = userEvent.setup();
      const workspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace }} />);
      const editor = await openRawReadme(user);

      await user.keyboard("{Control>}{Shift>}h{/Shift}{/Control}");
      const field = screen.getByRole("textbox", { name: "Search files" });
      await user.clear(field);
      await user.type(field, "Vista");
      await user.type(screen.getByRole("textbox", { name: "Replace with" }), "World");
      const results = screen.getByRole("tree", { name: "Results" });
      await within(results).findByRole("treeitem", { name: /readme\.md/ });
      await user.click(screen.getByRole("button", { name: "Replace All" }));

      const confirm = await screen.findByRole("dialog", { name: "Replace 1 match in 1 file? The files are saved." });
      await user.click(within(confirm).getByRole("button", { name: "Replace All" }));

      expect(await findToast("Replaced 1 match in 1 file.")).toBeInTheDocument();
      expect(workspace.textOf("readme.md")).toBe("# Hello World\nThis is notes.");
      await waitFor(() => expect(rawEditorText(editor)).toBe("# Hello World\nThis is notes."));
    });

    it("leaves the Explorer's tree whole while results show", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await searchFor(user, "hello");
      await within(screen.getByRole("tree", { name: "Results" })).findByRole("treeitem", { name: /readme\.md/ });

      await user.click(
        within(screen.getByRole("navigation", { name: "Activity bar" })).getByRole("button", { name: "Explorer" }),
      );

      expect(within(explorerPanel()).getByRole("button", { name: "readme.md" })).toBeVisible();
      expect(within(explorerPanel()).getByRole("button", { name: "data.csv" })).toBeVisible();
    });

    it("searches a folder with Find in Folder, from a folder's row and a root row", async () => {
      const user = userEvent.setup();
      const readTree = vi
        .fn()
        .mockResolvedValue([{ id: "docs", name: "docs", path: "docs", kind: "directory", children: [] }, ...ROOT_TREE]);
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability({ readTree }) }} />);
      await openFolderFromWelcome(user);

      fireEvent.contextMenu(within(explorerPanel()).getByRole("button", { name: "docs" }));
      await user.click(screen.getByRole("menuitem", { name: "Find in Folder" }));
      const field = screen.getByRole("textbox", { name: "Search files" });
      expect(field).toHaveValue('in:"My Notes/docs"');
      expect(field).toHaveFocus();

      await user.click(
        within(screen.getByRole("navigation", { name: "Activity bar" })).getByRole("button", { name: "Explorer" }),
      );
      fireEvent.contextMenu(within(explorerPanel()).getByRole("button", { name: "My Notes" }));
      await user.click(screen.getByRole("menuitem", { name: "Find in Folder" }));
      expect(screen.getByRole("textbox", { name: "Search files" })).toHaveValue('in:"My Notes"');
    });
  });

  describe("settings", () => {
    function settingsDialog() {
      return screen.findByRole("region", { name: "Settings" });
    }

    it("opens with Ctrl+, on its first section, and lists every section", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await user.keyboard("{Control>},{/Control}");
      const dialog = await settingsDialog();

      expect(
        within(within(dialog).getByRole("navigation", { name: "Settings sections" }))
          .getAllByRole("button")
          .map((item) => item.getAttribute("aria-label") ?? item.textContent),
        // The Workspaces group's buttons, then Vista's sections, with no workspace to list.
      ).toEqual([
        "Search Workspaces",
        "New Workspace…",
        "Appearance",
        "Language",
        "Editor",
        "Files",
        "Keyboard Shortcuts",
        "About",
      ]);
      expect(within(dialog).getByRole("button", { name: "Appearance" })).toHaveAttribute("aria-current", "page");
      expect(within(dialog).getByRole("button", { name: "Appearance" })).toHaveFocus();
      await user.click(within(dialog).getByRole("button", { name: "Editor" }));
      expect(within(dialog).getByRole("switch", { name: "Word wrap" })).toBeInTheDocument();
    });

    it("changes the text outside the Language section at once when a language is chosen", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await user.keyboard("{Control>},{/Control}");
      const dialog = await settingsDialog();
      await user.click(within(dialog).getByRole("button", { name: "Language" }));
      await user.selectOptions(within(dialog).getByRole("combobox", { name: "Language" }), "Español");

      // The navigation belongs to Settings, not to the section that was changed, so only a re-render from the
      // root shows it in the new language.
      expect(
        await within(within(dialog).getByRole("navigation", { name: "Secciones de la configuración" })).findByRole(
          "button",
          { name: "Idioma" },
        ),
      ).toHaveAttribute("aria-current", "page");

      // The commands are built once and kept, so they show the new language only if a language change rebuilds them.
      await user.click(within(dialog).getByRole("button", { name: "Atajos de teclado" }));
      expect(within(dialog).getByRole("heading", { name: "Archivo" })).toBeInTheDocument();
      expect(shortcutRow(dialog, "Guardar")).toBeInTheDocument();
    });

    it("shows the same section after a reload, and stays closed after a reload once closed", async () => {
      const user = userEvent.setup();
      const adapter = { platform: "web" as const, workspace: createMockWorkspaceCapability() };
      const { unmount } = render(<App adapter={adapter} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      await user.keyboard("{Control>},{/Control}");
      await user.click(within(await settingsDialog()).getByRole("button", { name: "Editor" }));
      unmount();

      const view = render(<App adapter={adapter} />);
      const dialog = await settingsDialog();
      expect(within(dialog).getByRole("button", { name: "Editor" })).toHaveAttribute("aria-current", "page");
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument());
      view.unmount();

      render(<App adapter={adapter} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
    });

    it("ignores a remembered section it doesn't know", async () => {
      sessionStorage.setItem("vista.settingsPage", JSON.stringify({ section: "nope", workspaceId: null }));
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
    });

    it("sets the theme in Appearance, and has no theme button outside it", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      expect(screen.queryByRole("button", { name: /theme/i })).not.toBeInTheDocument();

      await user.keyboard("{Control>},{/Control}");
      const dialog = await settingsDialog();
      const scheme = within(dialog).getByRole("radiogroup", { name: "Scheme" });
      const theme = within(dialog).getByRole("radiogroup", { name: "Theme" });
      await user.click(within(scheme).getByRole("radio", { name: "Light" }));
      expect(document.documentElement).toHaveAttribute("data-theme", "daylight-light");
      expect(localStorage.getItem("vista-theme")).toBe("daylight-light");

      // Choosing a theme keeps the scheme, and choosing a scheme keeps the theme.
      await user.click(within(theme).getByRole("radio", { name: "Ocean" }));
      expect(document.documentElement).toHaveAttribute("data-theme", "ocean-light");
      expect(document.documentElement).toHaveClass("theme-ocean");
      expect(within(scheme).getByRole("radio", { name: "Light" })).toBeChecked();

      await user.click(within(scheme).getByRole("radio", { name: "System" }));
      expect(JSON.parse(localStorage.getItem("vista-theme") ?? "null")).toEqual({
        name: "ocean-light",
        followSystem: true,
      });
      expect(within(scheme).getByRole("radio", { name: "System" })).toBeChecked();
      expect(within(theme).getByRole("radio", { name: "Ocean" })).toBeChecked();

      // Daylight following the system is the default, so nothing is kept for it.
      await user.click(within(theme).getByRole("radio", { name: "Daylight" }));
      await user.click(within(scheme).getByRole("radio", { name: "Dark" }));
      await user.click(within(scheme).getByRole("radio", { name: "System" }));
      expect(localStorage.getItem("vista-theme")).toBeNull();
      expect(within(theme).getByRole("radio", { name: "Daylight" })).toBeChecked();
    });

    it("keeps the chosen scheme while the browser blocks storage", async () => {
      // Where the browser blocks site data, merely reading `window.localStorage` throws.
      const blocked = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      });
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const user = userEvent.setup();
        render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
        await screen.findByRole("button", { name: "Open Folder…" });

        await user.keyboard("{Control>},{/Control}");
        const dialog = await settingsDialog();
        const scheme = within(dialog).getByRole("radiogroup", { name: "Scheme" });
        const theme = within(dialog).getByRole("radiogroup", { name: "Theme" });
        await user.click(within(scheme).getByRole("radio", { name: "Light" }));
        expect(within(scheme).getByRole("radio", { name: "Light" })).toBeChecked();

        // A choice the browser could not save still counts: another theme keeps the scheme.
        await user.click(within(theme).getByRole("radio", { name: "Ocean" }));
        expect(document.documentElement).toHaveAttribute("data-theme", "ocean-light");
        expect(within(scheme).getByRole("radio", { name: "Light" })).toBeChecked();

        // The theme manager outlives the test, so the default goes back without a saved choice.
        await user.click(within(theme).getByRole("radio", { name: "Daylight" }));
        await user.click(within(scheme).getByRole("radio", { name: "System" }));
        expect(within(scheme).getByRole("radio", { name: "System" })).toBeChecked();
      } finally {
        blocked.mockRestore();
        logged.mockRestore();
      }
    });

    it("sets contrast and motion in Appearance, on <html> and in the saved settings", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      // System resolves from the operating system, which asks for neither here.
      expect(document.documentElement).toHaveAttribute("data-contrast", "standard");
      expect(document.documentElement).toHaveAttribute("data-motion", "full");

      await user.keyboard("{Control>},{/Control}");
      const dialog = await settingsDialog();
      const contrast = within(dialog).getByRole("radiogroup", { name: "Contrast" });
      const motion = within(dialog).getByRole("radiogroup", { name: "Motion" });
      // Both are named Match system; the tooltip that describes each says what it follows.
      const matchContrast = within(dialog).getByRole("button", { name: "Match system", description: /contrast/ });
      const matchMotion = within(dialog).getByRole("button", { name: "Match system", description: /motion/ });

      // While matching the system, the cards show what it asks for, marked as the system's.
      expect(matchContrast).toHaveAttribute("aria-pressed", "true");
      expect(within(contrast).getByRole("radio", { name: "Standard" })).toBeChecked();
      expect(within(contrast).getByRole("radio", { name: "Standard" })).toHaveAccessibleDescription("System");
      expect(within(motion).getByRole("radio", { name: "All" })).toBeChecked();

      await user.click(within(contrast).getByRole("radio", { name: "More" }));
      await user.click(within(motion).getByRole("radio", { name: "None" }));
      expect(matchContrast).toHaveAttribute("aria-pressed", "false");
      expect(matchMotion).toHaveAttribute("aria-pressed", "false");
      expect(document.documentElement).toHaveAttribute("data-contrast", "more");
      expect(document.documentElement).toHaveAttribute("data-motion", "none");
      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "{}").appearance).toEqual({
        contrast: "more",
        motion: "none",
      });

      await user.click(within(motion).getByRole("radio", { name: "Reduced" }));
      expect(document.documentElement).toHaveAttribute("data-motion", "reduce");
      await user.click(matchContrast);
      await user.click(matchMotion);
      expect(document.documentElement).toHaveAttribute("data-contrast", "standard");
      expect(document.documentElement).toHaveAttribute("data-motion", "full");
      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "{}").appearance).toEqual({
        contrast: "system",
        motion: "system",
      });

      // Choosing the card the system already asks for pins it; turning the switch off keeps the card.
      await user.click(within(contrast).getByRole("radio", { name: "Standard" }));
      expect(matchContrast).toHaveAttribute("aria-pressed", "false");
      await user.click(matchMotion);
      expect(within(motion).getByRole("radio", { name: "All" })).toBeChecked();
      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "{}").appearance).toEqual({
        contrast: "standard",
        motion: "all",
      });
    });

    it("shows the version in About, and checks for updates on request where the host has an updater", async () => {
      const user = userEvent.setup();
      const updater = { check: vi.fn().mockResolvedValue(null) };
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      await user.click(screen.getByRole("option", { name: "Settings: About Vista" }));

      const dialog = await settingsDialog();
      expect(within(dialog).getByRole("button", { name: "About" })).toHaveAttribute("aria-current", "page");
      expect(within(dialog).getByRole("heading", { name: `Vista ${APP_VERSION}` })).toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: "Check for Updates" }));
      expect(await findToast("Vista is up to date.")).toBeInTheDocument();
      expect(updater.check).toHaveBeenCalledTimes(1);
    });

    it("turns checking at startup on in About, and remembers it", async () => {
      const user = userEvent.setup();
      const updater = { check: vi.fn().mockResolvedValue(null) };
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await user.keyboard("{Control>},{/Control}");
      const dialog = await settingsDialog();
      await user.click(within(dialog).getByRole("button", { name: "About" }));
      const startupSwitch = within(dialog).getByRole("switch", { name: "Check at startup" });
      expect(startupSwitch).not.toBeChecked();
      await user.click(startupSwitch);

      expect(startupSwitch).toBeChecked();
      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "null")).toMatchObject({
        updates: { checkAtStartup: true },
      });
      // It applies from the next start; turning it on asks nothing now.
      expect(updater.check).not.toHaveBeenCalled();
    });

    it("shows what the running version changed in About, from its changelog entry", async () => {
      const user = userEvent.setup();
      const entry = changelogEntryFor(APP_VERSION);
      // The release check makes the running version's entry exist; this reads the one inlined from docs/changelog/.
      expect(entry).toBeDefined();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await user.keyboard("{Control>},{/Control}");
      const settings = await settingsDialog();
      await user.click(within(settings).getByRole("button", { name: "About" }));
      await user.click(within(settings).getByRole("button", { name: `Changelog for Vista ${APP_VERSION}` }));

      const whatsNew = await screen.findByRole("dialog", { name: `What's new in Vista ${APP_VERSION}` });
      expect(within(whatsNew).getByText(entry?.description ?? "")).toBeInTheDocument();
      expect(within(whatsNew).getByRole("link", { name: "All versions" })).toHaveAttribute(
        "href",
        "https://vista.coden.dev/docs/changelog/",
      );
      for (const section of entry?.sections ?? []) {
        const heading = within(whatsNew).getByRole("heading", { name: section.heading });
        const shown = within(heading.closest("section") as HTMLElement)
          .getAllByRole("listitem")
          .map((item) => item.textContent);
        expect(shown).toEqual(
          section.items.map((item) =>
            inlineParts(item)
              .map((part) => part.text)
              .join(""),
          ),
        );
      }
      await user.click(within(whatsNew).getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog", { name: `What's new in Vista ${APP_VERSION}` })).not.toBeInTheDocument();
    });

    it("shows the running version's entry in the interface language, from its translated page", async () => {
      const user = userEvent.setup();
      const english = changelogEntryFor(APP_VERSION);
      const portuguese = changelogEntryFor(APP_VERSION, "pt-BR");
      // The release check makes the running version's translations exist.
      expect(portuguese?.description).toBeTruthy();
      expect(portuguese?.description).not.toBe(english?.description);
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      await user.keyboard("{Control>},{/Control}");
      const settings = await settingsDialog();
      await user.click(within(settings).getByRole("button", { name: "About" }));

      await act(() => i18n.setLocale("pt-BR"));
      await user.click(
        within(settings).getByRole("button", { name: `Registro de alterações do Vista ${APP_VERSION}` }),
      );

      const whatsNew = await screen.findByRole("dialog", { name: `Novidades do Vista ${APP_VERSION}` });
      expect(within(whatsNew).getByText(portuguese?.description ?? "")).toBeInTheDocument();
      expect(within(whatsNew).queryByText(english?.description ?? "")).not.toBeInTheDocument();
    });

    it("offers no update check in About when the host has no updater", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await user.keyboard("{Control>},{/Control}");
      const dialog = await settingsDialog();
      await user.click(within(dialog).getByRole("button", { name: "About" }));

      expect(within(dialog).getByRole("heading", { name: `Vista ${APP_VERSION}` })).toBeInTheDocument();
      expect(within(dialog).queryByRole("button", { name: "Check for Updates" })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("switch", { name: "Check at startup" })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("group", { name: "Updates" })).not.toBeInTheDocument();
    });

    it("links to the docs, the source, the download page, and the license, in the interface language", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      await user.keyboard("{Control>},{/Control}");
      const settings = await settingsDialog();
      await user.click(within(settings).getByRole("button", { name: "About" }));
      const links = within(settings).getByRole("navigation", { name: "Links" });

      // In the browser, a plain link opens in a new tab.
      expect(within(links).getByRole("link", { name: /^Docs/ })).toHaveAttribute(
        "href",
        "https://vista.coden.dev/docs/",
      );
      expect(within(links).getByRole("link", { name: /^Docs/ })).toHaveAttribute("target", "_blank");
      expect(within(links).getByRole("link", { name: /^GitHub/ })).toHaveAttribute(
        "href",
        "https://github.com/gustavohrm/vista",
      );
      expect(within(links).getByRole("link", { name: /^License/ })).toHaveAttribute(
        "href",
        "https://github.com/gustavohrm/vista/blob/main/LICENSE",
      );

      await act(() => i18n.setLocale("pt-BR"));
      expect(within(links).getByRole("link", { name: /^Baixar/ })).toHaveAttribute(
        "href",
        "https://vista.coden.dev/pt-BR/download/",
      );
    });

    it("opens a link through the host where it has a way to, and says when it fails", async () => {
      const user = userEvent.setup();
      const openUrl = vi.fn(() => Promise.reject(new Error("No browser")));
      vi.spyOn(console, "error").mockImplementation(() => {});
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), openUrl }} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      await user.keyboard("{Control>},{/Control}");
      const settings = await settingsDialog();
      await user.click(within(settings).getByRole("button", { name: "About" }));

      await user.click(within(settings).getByRole("link", { name: /^Docs/ }));

      expect(openUrl).toHaveBeenCalledWith("https://vista.coden.dev/docs/");
      expect(await screen.findByText(/Couldn't open the link\./)).toBeInTheDocument();
    });
  });

  describe("workspace settings", () => {
    async function openWorkspaceSettings(user: ReturnType<typeof userEvent.setup>) {
      await user.click(await screen.findByRole("button", { name: "Research" }));
      await user.click(screen.getByTitle('Settings for "Research"'));
      return screen.findByRole("region", { name: "Settings" });
    }

    function storedWorkspace() {
      return JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[0];
    }

    it("renames the workspace as the name is typed, and keeps the old name while it is invalid", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await openWorkspaceSettings(user);
      const name = within(dialog).getByRole("textbox", { name: "Name" });

      await user.clear(name);
      expect(within(dialog).getByRole("alert")).toHaveTextContent("Enter a name. The name stays “Research”.");
      expect(storedWorkspace().name).toBe("Research");
      await user.type(name, "  Thesis ");

      expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
      expect(storedWorkspace().name).toBe("Thesis");
      await user.click(within(dialog).getByRole("button", { name: "Close Settings" }));
      expect(screen.getByRole("button", { name: "Thesis" })).toBeInTheDocument();
    });

    it("refuses a name longer than 80 characters", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await openWorkspaceSettings(user);
      const name = within(dialog).getByRole("textbox", { name: "Name" });

      await user.clear(name);
      await user.paste("x".repeat(81));

      expect(within(dialog).getByRole("alert")).toHaveTextContent("Use at most 80 characters.");
      expect(storedWorkspace().name).toBe("Research");
    });

    it("changes the icon and colour at once", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await openWorkspaceSettings(user);

      await user.click(within(dialog).getByRole("radio", { name: "Book" }));
      await user.click(within(dialog).getByRole("radio", { name: "Rose" }));

      expect(within(dialog).getByRole("radio", { name: "Book" })).toBeChecked();
      expect(within(dialog).getByRole("radio", { name: "Rose" })).toBeChecked();
      expect(storedWorkspace()).toMatchObject({ icon: "book-open", color: "rose" });
    });

    it("takes a custom colour once the picker commits it, and leaves the palette's swatches unchosen", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await openWorkspaceSettings(user);
      const picker = within(dialog).getByLabelText("Custom colour");

      // Moving across the picker previews the colour without saving it.
      fireEvent.input(picker, { target: { value: "#3a7bd5" } });
      expect(storedWorkspace().color).not.toBe("#3a7bd5");

      fireEvent.change(picker, { target: { value: "#3A7BD5" } });

      expect(storedWorkspace().color).toBe("#3a7bd5");
      for (const radio of within(dialog).getAllByRole("radio", { name: /^(Neutral|Indigo|Emerald|Amber|Rose)$/ })) {
        expect(radio).not.toBeChecked();
      }

      await user.click(within(dialog).getByRole("radio", { name: "Rose" }));
      expect(storedWorkspace().color).toBe("rose");
    });

    it("lists the folders, and removes one after asking", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await openWorkspaceSettings(user);
      expect(
        within(dialog)
          .getAllByRole("listitem")
          .map((item) => item.querySelector(".truncate")?.textContent),
      ).toEqual(["notes", "sources"]);

      await user.click(within(dialog).getByRole("button", { name: 'Remove "sources" from the workspace' }));
      const confirm = await screen.findByRole("dialog", { name: 'Remove "sources" from the workspace?' });
      await user.click(within(confirm).getByRole("button", { name: "Remove" }));

      await waitFor(() => expect(within(dialog).getAllByRole("listitem")).toHaveLength(1));
      expect(storedWorkspace().folderIds).toEqual(["notes"]);
      expect(within(dialog).queryByRole("button", { name: /^Remove "notes"/ })).not.toBeInTheDocument();
    });

    it("adds a folder from Settings", async () => {
      const user = userEvent.setup();
      const extra = { id: "drafts", name: "drafts", rootPath: "/drafts" };
      const { capability } = createFoldersCapability([
        ...storedFolders(),
        { folder: extra, files: { "d.txt": PLAIN_TEXT } },
      ]);
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w1",
          workspaces: [{ id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 1 }],
        }),
      );
      vi.mocked(capability.pickFolder).mockResolvedValueOnce(extra);
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");
      const dialog = await openWorkspaceSettings(user);

      await user.click(within(dialog).getByRole("button", { name: "Add Folder to Workspace" }));

      await waitFor(() =>
        expect(
          within(dialog)
            .getAllByRole("listitem")
            .map((item) => item.querySelector(".truncate")?.textContent),
        ).toEqual(["notes", "drafts"]),
      );
      expect(storedWorkspace().folderIds).toEqual(["notes", "drafts"]);
    });
  });

  describe("workspace details in the folder", () => {
    async function openWorkspaceSettings(user: ReturnType<typeof userEvent.setup>, name = "Research") {
      const buttons = await screen.findAllByRole("button", { name });
      await user.click(buttons.find((button) => button.getAttribute("aria-haspopup") === "listbox")!);
      await user.click(screen.getByTitle(`Settings for "${name}"`));
      return screen.findByRole("region", { name: "Settings" });
    }

    function storedWorkspace() {
      return JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[0];
    }

    function workspaceFile(text: string | undefined) {
      return text === undefined ? undefined : JSON.parse(text);
    }

    async function storeInNotes(user: ReturnType<typeof userEvent.setup>, folder: (id: string) => MemoryWorkspace) {
      const dialog = await openWorkspaceSettings(user);
      await user.click(within(dialog).getByRole("radio", { name: "In notes/.vista" }));
      await waitFor(() => expect(folder("notes").textOf(".vista/workspace.json")).toBeDefined());
      return dialog;
    }

    it("stores the details in the home folder, with each folder's location", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders(), {
        relativeLocation: vi.fn(async () => null),
      });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await openWorkspaceSettings(user);
      expect(within(dialog).getByRole("radio", { name: "On this device" })).toBeChecked();

      await user.click(within(dialog).getByRole("radio", { name: "In notes/.vista" }));

      await waitFor(() => expect(within(dialog).getByRole("radio", { name: "In notes/.vista" })).toBeChecked());
      expect(workspaceFile(folder("notes").textOf(".vista/workspace.json"))).toEqual({
        version: 1,
        name: "Research",
        icon: "folder",
        color: "neutral",
        folders: [".", "../sources"],
      });
      expect(storedWorkspace()).toMatchObject({
        storage: "folder",
        locations: { ".": "notes", "../sources": "sources" },
      });
    });

    it("uses the location the host gives for a folder", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders(), {
        relativeLocation: vi.fn(async () => "deep/sources"),
      });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      await storeInNotes(user, folder);

      expect(workspaceFile(folder("notes").textOf(".vista/workspace.json"))?.folders).toEqual([".", "deep/sources"]);
    });

    it("keeps the details on the device when two folders would share a location, and says why", async () => {
      const user = userEvent.setup();
      const other: WorkspaceFolder = { id: "other", name: "sources", rootPath: "/elsewhere/sources" };
      const { capability, folder } = createFoldersCapability(
        [...storedFolders(), { folder: other, files: { "b.txt": PLAIN_TEXT } }],
        { relativeLocation: vi.fn(async () => null) },
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await openWorkspaceSettings(user);

      await user.click(within(dialog).getByRole("radio", { name: "In notes/.vista" }));

      expect(
        await findToast(
          'Two folders named "sources" would both be recorded as "../sources", so the details stay on this device.',
        ),
      ).toBeInTheDocument();
      expect(within(dialog).getByRole("radio", { name: "On this device" })).toBeChecked();
      expect(folder("notes").textOf(".vista/workspace.json")).toBeUndefined();
      expect(storedWorkspace().storage).not.toBe("folder");
    });

    it("refuses adding a folder that would share another folder's location in the file", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders(), {
        relativeLocation: vi.fn(async () => null),
      });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      await storeInNotes(user, folder);
      vi.mocked(capability.pickFolder).mockResolvedValueOnce({
        id: "other",
        name: "sources",
        rootPath: "/elsewhere/sources",
      });

      await user.click(within(explorerPanel()).getByRole("button", { name: "Add Folder to Workspace" }));

      expect(
        await findToast(
          '"sources" would be recorded as "../sources", like another folder of this workspace, so it can\'t be added while the details are stored in "notes".',
        ),
      ).toBeInTheDocument();
      expect(storedWorkspace().folderIds).toEqual(["notes", "sources"]);
      expect(capability.forgetFolder).toHaveBeenCalledWith("other");
    });

    it("forgets a folder the workspace file no longer lists once no workspace holds it", async () => {
      const { capability } = createFoldersCapability([
        {
          folder: NOTES_FOLDER,
          files: {
            "a.txt": PLAIN_TEXT,
            ".vista/workspace.json": JSON.stringify({ version: 1, name: "Research", folders: ["."] }),
          },
        },
        { folder: SOURCES_FOLDER, files: { "plan.txt": PLAIN_TEXT } },
      ]);
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w1",
          workspaces: [
            {
              id: "w1",
              name: "Research",
              folderIds: ["notes", "sources"],
              storage: "folder",
              locations: { ".": "notes", "../sources": "sources" },
              lastOpenedAt: 1,
            },
          ],
        }),
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      await findFileRows("a.txt");

      await waitFor(() => expect(capability.forgetFolder).toHaveBeenCalledWith("sources"));
      expect(storedWorkspace().folderIds).toEqual(["notes"]);
    });

    it("rewrites the file when the workspace's details change", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await storeInNotes(user, folder);

      const name = within(dialog).getByRole("textbox", { name: "Name" });
      await user.clear(name);
      await user.type(name, "Thesis");
      await user.click(within(dialog).getByRole("radio", { name: "Rose" }));

      await waitFor(() =>
        expect(workspaceFile(folder("notes").textOf(".vista/workspace.json"))).toMatchObject({
          name: "Thesis",
          color: "rose",
        }),
      );
    });

    it("keeps the details on the device when the file can't be written, and says why", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      vi.mocked(capability.writeFile).mockRejectedValueOnce(
        new WorkspaceError("permission-denied", "Permission to write to this folder was not granted."),
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await openWorkspaceSettings(user);

      await user.click(within(dialog).getByRole("radio", { name: "In notes/.vista" }));

      expect(
        await screen.findByText(
          `Couldn't store the details in "notes/.vista". Vista isn't allowed to use this folder. Open the folder again and allow access when asked.`,
        ),
      ).toBeInTheDocument();
      expect(within(dialog).getByRole("radio", { name: "On this device" })).toBeChecked();
      expect(storedWorkspace().storage).toBe("device");
    });

    it("deletes the file after asking when the details move back to the device", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await storeInNotes(user, folder);

      await user.click(within(dialog).getByRole("radio", { name: "On this device" }));
      const confirm = await screen.findByRole("dialog", { name: "Store the details on this device?" });
      expect(confirm).toHaveTextContent('Vista deletes "notes/.vista/workspace.json"');
      await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
      expect(folder("notes").textOf(".vista/workspace.json")).toBeDefined();
      expect(within(dialog).getByRole("radio", { name: "In notes/.vista" })).toBeChecked();

      await user.click(within(dialog).getByRole("radio", { name: "On this device" }));
      await user.click(
        within(await screen.findByRole("dialog", { name: "Store the details on this device?" })).getByRole("button", {
          name: "Delete File",
        }),
      );

      await waitFor(() => expect(folder("notes").textOf(".vista/workspace.json")).toBeUndefined());
      expect(within(dialog).getByRole("radio", { name: "On this device" })).toBeChecked();
      expect(storedWorkspace().storage).toBe("device");
      expect(storedWorkspace().locations).toBeUndefined();
    });

    it("won't remove the home folder while the details are stored in it", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await storeInNotes(user, folder);

      await user.click(within(dialog).getByRole("button", { name: 'Remove "notes" from the workspace' }));

      expect(
        await screen.findByText("The workspace's details are stored in this folder. Store them on this device first."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: 'Remove "notes" from the workspace?' })).not.toBeInTheDocument();
      expect(storedWorkspace().folderIds).toEqual(["notes", "sources"]);
    });

    it("rewrites the file without a folder removed from the workspace", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(storedFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("plan.txt");
      const dialog = await storeInNotes(user, folder);

      await user.click(within(dialog).getByRole("button", { name: 'Remove "sources" from the workspace' }));
      await user.click(
        within(await screen.findByRole("dialog", { name: 'Remove "sources" from the workspace?' })).getByRole(
          "button",
          { name: "Remove" },
        ),
      );

      await waitFor(() =>
        expect(workspaceFile(folder("notes").textOf(".vista/workspace.json"))?.folders).toEqual(["."]),
      );
    });

    it("doesn't offer the folder for a folder this browser can't write to", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability({
        pickFolder: vi.fn().mockResolvedValue({ id: "f1", name: "My Notes", rootPath: "/", accessMode: "fallback" }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));
      const dialog = await openWorkspaceSettings(user, "My Notes");

      // With one place to keep them, there is nothing to choose.
      expect(within(dialog).getByRole("textbox", { name: "Name" })).toBeInTheDocument();
      expect(within(dialog).queryByRole("radio", { name: "On this device" })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("radio", { name: "In My Notes/.vista" })).not.toBeInTheDocument();
    });
  });

  describe("opening a folder that holds workspace details", () => {
    const DRAFTS_FOLDER: WorkspaceFolder = { id: "drafts", name: "drafts", rootPath: "/drafts" };
    const fileText = (details: object) => JSON.stringify({ version: 1, ...details });

    /** `drafts` holds the details of Thesis, whose other folder is `../sources`; Research holds `notes`. */
    function thesisFolders(
      text = fileText({ name: "Thesis", icon: "book-open", folders: [".", "../sources"] }),
    ): StoredFolder[] {
      return [
        { folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } },
        { folder: DRAFTS_FOLDER, files: { "d.txt": PLAIN_TEXT, ".vista/workspace.json": text } },
        { folder: SOURCES_FOLDER, files: { "plan.txt": PLAIN_TEXT } },
      ];
    }

    function researchOnly(setup: ReturnType<typeof createFoldersCapability>) {
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w1",
          workspaces: [{ id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 1 }],
        }),
      );
      return setup;
    }

    async function openFolderFromSwitcher(user: ReturnType<typeof userEvent.setup>, current: string) {
      const buttons = await screen.findAllByRole("button", { name: current });
      await user.click(buttons.find((button) => button.getAttribute("aria-haspopup") === "listbox")!);
      await user.click(screen.getByRole("option", { name: "Open Folder…" }));
    }

    function switcherButton(name: string) {
      return screen
        .getAllByRole("button", { name })
        .find((button) => button.getAttribute("aria-haspopup") === "listbox");
    }

    function storedThesis() {
      const list = JSON.parse(localStorage.getItem("vista.workspaces") ?? "null");
      return list.workspaces.find((workspace: { name: string }) => workspace.name === "Thesis");
    }

    it("opens the workspace the file describes, finding its other folders on the desktop", async () => {
      const user = userEvent.setup();
      const { capability } = researchOnly(
        createFoldersCapability(thesisFolders(), {
          resolveRelative: vi.fn(async (_from, location: string) =>
            location === "../sources" ? SOURCES_FOLDER : null,
          ),
        }),
      );
      vi.mocked(capability.pickFolder).mockResolvedValueOnce(DRAFTS_FOLDER);
      render(<App adapter={{ platform: "native", workspace: capability }} />);
      await findFileRows("a.txt");

      await openFolderFromSwitcher(user, "Research");

      expect(await within(await findExplorerPanel()).findByRole("button", { name: "plan.txt" })).toBeInTheDocument();
      expect(within(explorerPanel()).getByRole("button", { name: "d.txt" })).toBeInTheDocument();
      expect(switcherButton("Thesis")).toBeDefined();
      expect(storedThesis()).toMatchObject({
        icon: "book-open",
        folderIds: ["drafts", "sources"],
        storage: "folder",
        locations: { ".": "drafts", "../sources": "sources" },
      });
      expect(capability.writeFile).not.toHaveBeenCalled();
    });

    it("keeps a workspace opened while a picked folder's file was still read", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(thesisFolders());
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w1",
          workspaces: [
            { id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 2 },
            { id: "w2", name: "Work", folderIds: ["sources"], lastOpenedAt: 1 },
          ],
        }),
      );
      let releaseStat = () => {};
      const held = new Promise<void>((resolve) => {
        releaseStat = resolve;
      });
      capability.stat.mockImplementation(async (target, path) => {
        if (target.id === "drafts") {
          await held;
        }
        return folder(target.id).stat(target, path);
      });
      vi.mocked(capability.pickFolder).mockResolvedValueOnce(DRAFTS_FOLDER);
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");

      await openFolderFromSwitcher(user, "Research");
      await waitFor(() => expect(capability.stat).toHaveBeenCalledWith(DRAFTS_FOLDER, ".vista/workspace.json"));
      // The switcher waits while the folder loads, but Settings can still open another workspace.
      await user.keyboard("{Control>},{/Control}");
      const page = await screen.findByRole("region", { name: "Settings" });
      const nav = within(within(page).getByRole("navigation", { name: "Settings sections" }));
      await user.click(await nav.findByRole("button", { name: "Work" }));
      await user.click(await within(page).findByRole("button", { name: "Open" }));
      await waitFor(() => expect(switcherButton("Work")).toBeDefined());
      releaseStat();

      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(switcherButton("Work")).toBeDefined();
      expect(storedThesis()).toBeUndefined();
    });

    it("asks for a folder the browser can't find by itself, by its name", async () => {
      const user = userEvent.setup();
      const { capability } = researchOnly(
        createFoldersCapability(thesisFolders(fileText({ name: "Thesis", folders: [".", "../shelf/sources"] }))),
      );
      vi.mocked(capability.pickFolder)
        .mockResolvedValueOnce(DRAFTS_FOLDER)
        .mockResolvedValueOnce(NOTES_FOLDER)
        .mockResolvedValueOnce(SOURCES_FOLDER);
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");
      await openFolderFromSwitcher(user, "Research");
      await within(await findExplorerPanel()).findByRole("button", { name: "d.txt" });
      expect(
        within(explorerPanel()).getByText("This folder can't be found. It may have been moved or deleted."),
      ).toBeInTheDocument();

      await user.click(within(explorerPanel()).getByRole("button", { name: "Locate…" }));
      expect(await screen.findByText('Pick the folder named "sources".')).toBeInTheDocument();
      expect(capability.forgetFolder).not.toHaveBeenCalledWith("notes");

      await user.click(within(explorerPanel()).getByRole("button", { name: "Locate…" }));

      expect(await within(await findExplorerPanel()).findByRole("button", { name: "plan.txt" })).toBeInTheDocument();
      expect(storedThesis()).toMatchObject({
        folderIds: ["drafts", "sources"],
        locations: { ".": "drafts", "../shelf/sources": "sources" },
      });
      expect(capability.writeFile).not.toHaveBeenCalled();
    });

    /** Thesis, kept in `drafts`, which this device found `../sources` for before; Research holds `notes`. */
    function storedThesisToo(lastWorkspaceId: string) {
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId,
          workspaces: [
            { id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 1 },
            {
              id: "w2",
              name: "Thesis",
              icon: "book-open",
              folderIds: ["drafts", "sources"],
              lastOpenedAt: 2,
              storage: "folder",
              locations: { ".": "drafts", "../sources": "sources" },
            },
          ],
        }),
      );
    }

    it("drops the folder this device had found at a location that isn't found now, along with it", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(thesisFolders());
      storedThesisToo("w2");
      // The host has nothing for the folder anymore, and can't find one at its location.
      capability.restoreFolder.mockImplementation(async (id) =>
        id === "sources"
          ? { status: "none" }
          : { status: "restored", folder: id === "drafts" ? DRAFTS_FOLDER : NOTES_FOLDER },
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await within(await findExplorerPanel()).findByRole("button", { name: "Locate…" });

      await user.click(within(explorerPanel()).getByRole("button", { name: "Remove Folder from Workspace" }));
      const dialog = await screen.findByRole("dialog", { name: 'Remove "sources" from the workspace?' });
      await user.click(within(dialog).getByRole("button", { name: "Remove" }));

      await waitFor(() =>
        expect(storedThesis()).toMatchObject({ folderIds: ["drafts"], locations: { ".": "drafts" } }),
      );
      expect(storedThesis().locations).not.toHaveProperty("../sources");
      await waitFor(() => expect(capability.forgetFolder).toHaveBeenCalledWith("sources"));
    });

    it("opens a workspace kept in its folder with a change to its page still being written", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(thesisFolders());
      storedThesisToo("w1");
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const write = capability.writeFile.getMockImplementation()!;
      capability.writeFile.mockImplementation(async (...args) => {
        await held;
        return write(...args);
      });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");
      await user.keyboard("{Control>},{/Control}");
      const page = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(page).getByRole("button", { name: "Thesis" }));
      const name = await within(page).findByRole("textbox", { name: "Name" });

      await user.type(name, " 2");
      await waitFor(() => expect(capability.writeFile).toHaveBeenCalled());
      await user.click(within(page).getByRole("button", { name: "Open" }));
      release();

      await waitFor(() => expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument());
      expect(switcherButton("Thesis 2")).toBeDefined();
      expect(storedThesis()).toBeUndefined();
      expect(JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[1].name).toBe("Thesis 2");
      expect(JSON.parse(folder("drafts").textOf(".vista/workspace.json") ?? "null")?.name).toBe("Thesis 2");
    });

    it("keeps the file's settings and the fields it doesn't know when its page changes the workspace", async () => {
      const user = userEvent.setup();
      const text = fileText({
        name: "Thesis",
        icon: "book-open",
        folders: [".", "../sources"],
        settings: { editor: { wordWrap: false, fontSize: 14 } },
        pinned: ["d.txt"],
      });
      const { capability, folder } = createFoldersCapability(thesisFolders(text));
      storedThesisToo("w1");
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");
      await user.keyboard("{Control>},{/Control}");
      const page = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(page).getByRole("button", { name: "Thesis" }));
      const name = await within(page).findByRole("textbox", { name: "Name" });

      await user.type(name, " 2");

      await waitFor(() =>
        expect(JSON.parse(folder("drafts").textOf(".vista/workspace.json") ?? "null")).toEqual({
          version: 1,
          name: "Thesis 2",
          icon: "book-open",
          folders: [".", "../sources"],
          settings: { editor: { wordWrap: false, fontSize: 14 } },
          pinned: ["d.txt"],
          color: "neutral",
        }),
      );
    });

    it("doesn't open a workspace whose file can't be read once it is deleted while its folder is read", async () => {
      const user = userEvent.setup();
      const { capability, folder } = createFoldersCapability(thesisFolders("not json"));
      storedThesisToo("w1");
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");
      let releaseRead = () => {};
      const read = new Promise<void>((resolve) => {
        releaseRead = resolve;
      });
      capability.readTree.mockImplementation(async (target) => {
        if (target.id === "drafts") {
          await read;
        }
        return folder(target.id).readTree(target);
      });
      await user.keyboard("{Control>},{/Control}");
      const page = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(page).getByRole("button", { name: "Thesis" }));

      await user.click(await within(page).findByRole("button", { name: "Open" }));
      await waitFor(() => expect(capability.readTree).toHaveBeenCalledWith(DRAFTS_FOLDER));
      await user.click(within(page).getByRole("button", { name: "Delete" }));
      await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(storedThesis()).toBeUndefined());
      releaseRead();

      await waitFor(() => expect(capability.readTree).toHaveResolvedTimes(2));
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(switcherButton("Research")).toBeDefined();
      expect(JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces).toHaveLength(1);
    });

    it("drops a folder that wasn't found from the workspace and its file", async () => {
      const user = userEvent.setup();
      const { capability, folder } = researchOnly(createFoldersCapability(thesisFolders()));
      vi.mocked(capability.pickFolder).mockResolvedValueOnce(DRAFTS_FOLDER);
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");
      await openFolderFromSwitcher(user, "Research");
      await within(await findExplorerPanel()).findByRole("button", { name: "Locate…" });

      await user.click(within(explorerPanel()).getByRole("button", { name: "Remove Folder from Workspace" }));
      const dialog = await screen.findByRole("dialog", { name: 'Remove "sources" from the workspace?' });
      await user.click(within(dialog).getByRole("button", { name: "Remove" }));

      await waitFor(() =>
        expect(within(explorerPanel()).queryByRole("button", { name: "Locate…" })).not.toBeInTheDocument(),
      );
      await waitFor(() =>
        expect(JSON.parse(folder("drafts").textOf(".vista/workspace.json") ?? "null")?.folders).toEqual(["."]),
      );
    });

    it("opens a folder whose file it can't read as a plain folder, and leaves the file alone", async () => {
      const user = userEvent.setup();
      const text = JSON.stringify({ version: 2, name: "Thesis" });
      const { capability, folder } = researchOnly(createFoldersCapability(thesisFolders(text)));
      vi.mocked(capability.pickFolder).mockResolvedValueOnce(DRAFTS_FOLDER);
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");

      await openFolderFromSwitcher(user, "Research");

      expect(
        await screen.findByText(
          '"drafts" has workspace details this version of Vista can\'t read, so it opened as a plain folder.',
        ),
      ).toBeInTheDocument();
      expect(switcherButton("drafts")).toBeDefined();
      expect(storedThesis()).toBeUndefined();
      expect(folder("drafts").textOf(".vista/workspace.json")).toBe(text);
    });

    it("doesn't read a file over the size limit, and opens the folder as a plain folder", async () => {
      const user = userEvent.setup();
      const { capability, folder } = researchOnly(createFoldersCapability(thesisFolders()));
      vi.mocked(capability.stat).mockImplementation(async (target, path) =>
        path === ".vista/workspace.json"
          ? { size: 20 * 1024 * 1024, modifiedAt: 1 }
          : folder(target.id).stat(target, path),
      );
      vi.mocked(capability.pickFolder).mockResolvedValueOnce(DRAFTS_FOLDER);
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");

      await openFolderFromSwitcher(user, "Research");

      expect(
        await screen.findByText(
          '"drafts" has workspace details this version of Vista can\'t read, so it opened as a plain folder.',
        ),
      ).toBeInTheDocument();
      expect(capability.readFile).not.toHaveBeenCalledWith(DRAFTS_FOLDER, ".vista/workspace.json");
      expect(storedThesis()).toBeUndefined();
    });

    it("reads the file again when the workspace reopens, so changes made elsewhere show", async () => {
      const { capability, folder } = createFoldersCapability(thesisFolders());
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w2",
          workspaces: [
            {
              id: "w2",
              name: "Thesis",
              folderIds: ["drafts", "sources"],
              storage: "folder",
              locations: { ".": "drafts", "../sources": "sources" },
              lastOpenedAt: 1,
            },
          ],
        }),
      );
      await folder("drafts").writeFile(
        DRAFTS_FOLDER,
        ".vista/workspace.json",
        new TextEncoder().encode(fileText({ name: "Dissertation", color: "amber", folders: [".", "../sources"] })),
      );
      vi.mocked(capability.writeFile).mockClear();
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      expect(await within(await findExplorerPanel()).findByRole("button", { name: "plan.txt" })).toBeInTheDocument();
      expect(switcherButton("Dissertation")).toBeDefined();
      expect(JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[0]).toMatchObject({
        name: "Dissertation",
        color: "amber",
      });
      expect(capability.writeFile).not.toHaveBeenCalled();
    });

    /** Thesis, stored in `drafts` with `sources` at `sourcesLocation`, opened last; `drafts` holds `text`. */
    async function storedThesisWith(text: string, sourcesLocation = "../sources") {
      const setup = createFoldersCapability(thesisFolders());
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w2",
          workspaces: [
            {
              id: "w2",
              name: "Thesis",
              folderIds: ["drafts", "sources"],
              storage: "folder",
              locations: { ".": "drafts", [sourcesLocation]: "sources" },
              lastOpenedAt: 1,
            },
          ],
        }),
      );
      await setup.folder("drafts").writeFile(DRAFTS_FOLDER, ".vista/workspace.json", new TextEncoder().encode(text));
      vi.mocked(setup.capability.writeFile).mockClear();
      return setup;
    }

    it("writes the file again once the details change after it was read", async () => {
      const user = userEvent.setup();
      const { capability, folder } = await storedThesisWith(fileText({ name: "Thesis", folders: [".", "../sources"] }));
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await within(await findExplorerPanel()).findByRole("button", { name: "plan.txt" });

      await user.click(switcherButton("Thesis")!);
      await user.click(screen.getByTitle('Settings for "Thesis"'));
      const dialog = await screen.findByRole("region", { name: "Settings" });
      await user.clear(within(dialog).getByRole("textbox", { name: "Name" }));
      await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Dissertation");

      await waitFor(() =>
        expect(JSON.parse(folder("drafts").textOf(".vista/workspace.json") ?? "null")).toMatchObject({
          name: "Dissertation",
          folders: [".", "../sources"],
        }),
      );
    });

    it("reads the file once access to its folder is allowed, and doesn't write over it", async () => {
      const user = userEvent.setup();
      const { capability } = await storedThesisWith(
        fileText({ name: "Dissertation", color: "amber", folders: [".", "../sources"] }),
      );
      let isAllowed = false;
      capability.restoreFolder.mockImplementation(async (id) => {
        if (id === "sources") {
          return { status: "restored", folder: SOURCES_FOLDER };
        }
        return isAllowed
          ? { status: "restored", folder: DRAFTS_FOLDER }
          : { status: "needs-permission", name: "drafts" };
      });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await user.click(await screen.findByRole("button", { name: "Thesis" }));
      await within(await findExplorerPanel()).findByRole("button", { name: "plan.txt" });

      isAllowed = true;
      await user.click(within(explorerPanel()).getByRole("button", { name: "Allow Access" }));

      expect(await within(await findExplorerPanel()).findByRole("button", { name: "d.txt" })).toBeInTheDocument();
      expect(switcherButton("Dissertation")).toBeDefined();
      expect(JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[0]).toMatchObject({
        name: "Dissertation",
        color: "amber",
      });
      expect(capability.writeFile).not.toHaveBeenCalled();
    });

    it("keeps a folder's location when access to it is allowed", async () => {
      const user = userEvent.setup();
      const { capability, folder } = await storedThesisWith(
        fileText({ name: "Thesis", folders: [".", "inner/sources"] }),
        "inner/sources",
      );
      let isAllowed = false;
      capability.restoreFolder.mockImplementation(async (id) => {
        if (id === "drafts") {
          return { status: "restored", folder: DRAFTS_FOLDER };
        }
        return isAllowed
          ? { status: "restored", folder: SOURCES_FOLDER }
          : { status: "needs-permission", name: "sources" };
      });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await user.click(await screen.findByRole("button", { name: "Thesis" }));
      await within(await findExplorerPanel()).findByRole("button", { name: "d.txt" });

      isAllowed = true;
      await user.click(within(explorerPanel()).getByRole("button", { name: "Allow Access" }));
      expect(await within(explorerPanel()).findByRole("button", { name: "plan.txt" })).toBeInTheDocument();

      await user.click(switcherButton("Thesis")!);
      await user.click(screen.getByTitle('Settings for "Thesis"'));
      const dialog = await screen.findByRole("region", { name: "Settings" });
      await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "!");
      await waitFor(() =>
        expect(JSON.parse(folder("drafts").textOf(".vista/workspace.json") ?? "null")).toMatchObject({
          name: "Thesis!",
          folders: [".", "inner/sources"],
        }),
      );
    });

    it("reopens a workspace whose file it can no longer read as a plain folder", async () => {
      const text = JSON.stringify({ version: 2, name: "Thesis" });
      const { capability, folder } = await storedThesisWith(text);
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      expect(
        await screen.findByText(
          '"drafts" has workspace details this version of Vista can\'t read, so it opened as a plain folder.',
        ),
      ).toBeInTheDocument();
      expect(await within(await findExplorerPanel()).findByRole("button", { name: "d.txt" })).toBeInTheDocument();
      expect(within(explorerPanel()).queryByRole("button", { name: "plan.txt" })).not.toBeInTheDocument();
      expect(switcherButton("drafts")).toBeDefined();
      expect(folder("drafts").textOf(".vista/workspace.json")).toBe(text);
    });

    it("keeps the details on the device when the file is gone from the folder", async () => {
      const { capability } = createFoldersCapability([{ folder: DRAFTS_FOLDER, files: { "d.txt": PLAIN_TEXT } }]);
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w2",
          workspaces: [
            {
              id: "w2",
              name: "Thesis",
              folderIds: ["drafts"],
              storage: "folder",
              locations: { ".": "drafts" },
              lastOpenedAt: 1,
            },
          ],
        }),
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      expect(
        await screen.findByText(
          '"drafts/.vista/workspace.json" is gone, so the workspace\'s details are kept on this device now.',
        ),
      ).toBeInTheDocument();
      expect(await within(await findExplorerPanel()).findByRole("button", { name: "d.txt" })).toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[0].storage).toBe("device");
      expect(capability.writeFile).not.toHaveBeenCalled();
    });
  });

  describe("recent workspaces", () => {
    /** Research holds `notes`, Work holds `sources`; Research was used last unless `lastWorkspaceId` says otherwise. */
    function twoWorkspaces(lastWorkspaceId: string | null = "w1", workFolderIds = ["sources"]) {
      const setup = createFoldersCapability(storedFolders());
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId,
          workspaces: [
            { id: "w1", name: "Research", icon: "book-open", folderIds: ["notes"], lastOpenedAt: 2 },
            { id: "w2", name: "Work", folderIds: workFolderIds, lastOpenedAt: 1 },
          ],
        }),
      );
      return setup;
    }

    it("switches workspaces from the switcher, and each keeps its own tabs", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await user.click((await findFileRows("a.txt"))[0]!);
      await screen.findByRole("textbox", { name: "Raw text content of a.txt" });

      await user.click(screen.getByRole("button", { name: "Research" }));
      expect(screen.getByRole("option", { name: "Research" })).toBeChecked();
      const work = await screen.findByRole("option", { name: "Work" });
      await user.click(work);

      expect(await within(await findExplorerPanel()).findByRole("button", { name: "plan.txt" })).toBeInTheDocument();
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Work" }));
      await user.click(screen.getByRole("option", { name: "Research" }));

      expect(await screen.findByRole("textbox", { name: "Raw text content of a.txt" })).toBeInTheDocument();
      expect(capability.restoreFolder).toHaveBeenLastCalledWith("notes", { interactive: true });
    });

    it("still shows a restored tab after switching to a workspace with the same folder mid-read", async () => {
      const user = userEvent.setup();
      // Both workspaces hold `notes` and restore a tab of its a.txt; the host opens a new folder object each time.
      const { capability, folder } = twoWorkspaces("w1", ["notes"]);
      for (const id of ["w1", "w2"]) {
        localStorage.setItem(
          `vista.session.${id}`,
          JSON.stringify({ version: 1, tabs: [{ folderId: "notes", path: "a.txt", viewMode: "raw" }], activeIndex: 0 }),
        );
      }
      capability.restoreFolder.mockImplementation(async (id) =>
        id === "notes" ? { status: "restored", folder: { ...NOTES_FOLDER } } : { status: "none" },
      );
      let releaseFirstRead = () => {};
      const firstRead = new Promise<void>((resolve) => {
        releaseFirstRead = resolve;
      });
      let reads = 0;
      capability.readFile.mockImplementation(async (target, path) => {
        if (path === "a.txt" && reads++ === 0) {
          await firstRead;
        }
        return folder("notes").readFile(target, path);
      });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await waitFor(() => expect(reads).toBe(1));

      await user.click(screen.getByRole("button", { name: "Research" }));
      await user.click(await screen.findByRole("option", { name: "Work" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Work" })).toBeInTheDocument());
      releaseFirstRead();

      expect(await screen.findByRole("textbox", { name: "Raw text content of a.txt" })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /^a.txt/ })).toBeInTheDocument();
    });

    it("closes the workspace to the start screen, and reopening it brings back its tabs", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await user.click((await findFileRows("a.txt"))[0]!);
      await screen.findByRole("textbox", { name: "Raw text content of a.txt" });

      await user.click(screen.getByRole("button", { name: "Research" }));
      await user.click(await screen.findByRole("option", { name: "Close Workspace" }));

      expect(await screen.findByRole("heading", { name: "Recent workspaces" })).toBeInTheDocument();
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").lastWorkspaceId).toBeNull();

      await user.click(screen.getByRole("button", { name: "Research" }));
      expect(await screen.findByRole("textbox", { name: "Raw text content of a.txt" })).toBeInTheDocument();
    });

    it("keeps the switcher in the title bar with no workspace open, offering every workspace", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces(null);
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      await user.click(await screen.findByRole("button", { name: "No workspace" }));

      expect(await screen.findByRole("option", { name: "Research" })).not.toBeChecked();
      expect(screen.getByRole("option", { name: "Work" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Open Folder…" })).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: "Close Workspace" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Go to file" })).not.toBeInTheDocument();

      await user.click(screen.getByRole("option", { name: "Work" }));
      expect(await screen.findByRole("button", { name: "Work" })).toHaveAttribute("aria-haspopup", "listbox");
    });

    function storedWorkspaces(): {
      id: string;
      name: string;
      storage?: string;
      hiddenFromRecent?: true;
      folderIds: string[];
    }[] {
      return JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces;
    }

    it("turns the switcher into a search field that finds every workspace, past Recent", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();

      await user.click(screen.getByRole("button", { name: "Research" }));
      const list = await screen.findByRole("listbox", { name: "Workspaces" });
      expect(screen.getByRole("combobox", { name: "Search workspaces" })).toHaveFocus();
      // The recent workspaces, then Open Folder and Close Workspace together.
      expect(
        within(list)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Research", "Work", "Open Folder…", "Close Workspace"]);
      expect(within(list).getAllByRole("separator")).toHaveLength(1);
      expect(within(list).queryByRole("option", { name: "Workspace Settings…" })).not.toBeInTheDocument();

      // Shift+Delete takes the picked workspace out of Recent; typing still finds it.
      await user.keyboard("{ArrowDown}{Shift>}{Delete}{/Shift}");
      expect(within(list).queryByRole("option", { name: "Work" })).not.toBeInTheDocument();
      // The actions stay below the matches whatever is typed, even when no workspace matches.
      await user.keyboard("zz");
      expect(within(list).getByText("No matching workspaces")).toBeInTheDocument();
      expect(within(list).getAllByRole("separator")).toHaveLength(1);
      expect(
        within(list)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Open Folder…", "Close Workspace"]);
      await user.keyboard("{Backspace}{Backspace}wo");
      expect(
        within(list)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Work", "Open Folder…", "Close Workspace"]);
      expect(within(list).queryByTitle('Remove "Work" from Recent')).not.toBeInTheDocument();
      await user.keyboard("{Enter}");

      expect(await screen.findByRole("button", { name: "Work" })).toHaveFocus();
      expect(storedWorkspaces().find((workspace) => workspace.id === "w2")?.hiddenFromRecent).toBeUndefined();
    });

    it("closes the switcher's list as Tab or Shift+Tab moves focus on", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();
      const switcher = screen.getByRole("button", { name: "Research" });

      const leaveWith = async (key: string) => {
        await user.click(switcher);
        expect(screen.getByRole("combobox", { name: "Search workspaces" })).toHaveFocus();
        await user.keyboard(key);

        expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
        expect(switcher).not.toHaveFocus();
        expect(document.activeElement).not.toBe(document.body);
      };
      await leaveWith("{Tab}");
      await leaveWith("{Shift>}{Tab}{/Shift}");
    });

    it("leaves Enter to an input method composing text in the search field", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();
      await user.click(screen.getByRole("button", { name: "Research" }));
      const field = screen.getByRole("combobox", { name: "Search workspaces" });
      await user.keyboard("zz");

      // With no match, the highlighted row is Open Folder…, which Enter would run.
      fireEvent.keyDown(field, { key: "Enter", isComposing: true });

      expect(screen.getByRole("listbox")).toBeInTheDocument();
      expect(capability.pickFolder).not.toHaveBeenCalled();
    });

    it("gives focus back to the switcher when Settings, opened from one of its rows, closes", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();
      const switcher = screen.getByRole("button", { name: "Research" });

      await user.click(switcher);
      await user.keyboard("{Control>},{/Control}");
      const page = await screen.findByRole("region", { name: "Settings" });
      expect(within(page).getByRole("heading", { name: "Research" })).toBeInTheDocument();
      await user.keyboard("{Escape}");

      await waitFor(() => expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument());
      expect(switcher).toHaveFocus();
    });

    it("keeps the list, and the buttons on its rows, inside the window's width", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();

      await user.click(screen.getByRole("button", { name: "Research" }));

      const { style } = screen.getByRole("listbox");
      expect(style.maxWidth).toMatch(/100vw/);
      // The width it opened at stays its least only while that fits, as the window narrows.
      expect(style.minWidth).toMatch(/100vw/);
      expect(within(screen.getByRole("option", { name: /^Work/ })).getByText("Work")).toHaveClass("truncate");
    });

    it("leaves Shift+Delete to the search field, and Ctrl+, to Settings, on a row they don't act on", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();

      await user.click(screen.getByRole("button", { name: "Research" }));
      const field = screen.getByRole("combobox", { name: "Search workspaces" });
      // The open workspace's row, first, can't be removed from Recent.
      expect(fireEvent.keyDown(field, { key: "Delete", shiftKey: true })).toBe(true);

      await user.keyboard("{ArrowUp}");
      expect(screen.getByRole("option", { name: "Close Workspace" })).toHaveAttribute("aria-selected", "true");
      await user.keyboard("{Control>},{/Control}");

      const page = await screen.findByRole("region", { name: "Settings" });
      expect(within(page).getByRole("heading", { name: "Research" })).toBeInTheDocument();
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    });

    it("leaves a workspace that has never been opened out of Recent, and finds it by typing after those opened", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(storedFolders());
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w1",
          workspaces: [
            { id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 2 },
            { id: "w2", name: "Work", folderIds: ["sources"], lastOpenedAt: 1 },
            { id: "w3", name: "Workshop", folderIds: ["sources"], lastOpenedAt: 0 },
          ],
        }),
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();

      await user.click(screen.getByRole("button", { name: "Research" }));
      const list = await screen.findByRole("listbox", { name: "Workspaces" });
      expect(within(list).queryByRole("option", { name: "Workshop" })).not.toBeInTheDocument();
      await user.keyboard("wo");
      expect(
        within(list)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Work", "Workshop", "Open Folder…", "Close Workspace"]);
    });

    it("opens any workspace's page in Settings from its row in the switcher, the open one's too", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();

      await user.click(screen.getByRole("button", { name: "Research" }));
      await user.click(screen.getByTitle('Settings for "Research"'));
      const page = await screen.findByRole("region", { name: "Settings" });
      expect(within(page).getByRole("heading", { name: "Research" })).toBeInTheDocument();
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

      // Ctrl+, opens the picked one's page, not the open one's, and Settings stays open.
      await user.click(
        screen.getAllByRole("button", { name: "Research" }).find((button) => button.hasAttribute("aria-haspopup"))!,
      );
      await user.keyboard("{ArrowDown}{Control>},{/Control}");
      expect(await within(page).findByRole("heading", { name: "Work" })).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Settings" })).toBe(page);
    });

    it("removes a workspace from Recent in the switcher, keeping the menu open and the workspace", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findExplorerPanel();

      await user.click(screen.getByRole("button", { name: "Research" }));
      const menu = await screen.findByRole("listbox", { name: "Workspaces" });
      // The open workspace has no X: it would come back the next time it opens.
      expect(within(menu).queryByTitle('Remove "Research" from Recent')).not.toBeInTheDocument();
      await user.click(within(menu).getByTitle('Remove "Work" from Recent'));

      expect(within(menu).queryByRole("option", { name: "Work" })).not.toBeInTheDocument();
      expect(within(menu).getByRole("option", { name: "Research" })).toBeChecked();
      expect(storedWorkspaces().find((workspace) => workspace.id === "w2")).toMatchObject({ hiddenFromRecent: true });
      expect(capability.forgetFolder).not.toHaveBeenCalled();
    });

    it("holds the switcher and Open Folder until the last workspace has been restored", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      const restoreFolder = capability.restoreFolder;
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      capability.restoreFolder = vi.fn(async (id, options) => {
        await held;
        return restoreFolder(id, options);
      });
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      // Opening another workspace now could finish first and then be replaced by the restored one.
      expect(await screen.findByRole("button", { name: "No workspace" })).toBeDisabled();
      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      expect(await screen.findByRole("option", { name: /^Workspace: Open Folder…/ })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      await user.keyboard("{Escape}");

      release();
      expect(await screen.findByRole("button", { name: "Research" })).toBeEnabled();
    });

    it("writes the logo only when the start screen is the first view, and plays the opening after a close", async () => {
      resetStartIntro();
      const user = userEvent.setup();
      const { capability } = twoWorkspaces();
      const { container } = render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");

      await user.click(screen.getByRole("button", { name: "Research" }));
      await user.click(await screen.findByRole("option", { name: "Close Workspace" }));

      await screen.findByRole("heading", { name: "Recent workspaces" });
      // The written logo is an image of the stroke; the opening plays on the logo drawn inline.
      expect(container.querySelector("h1 img")).not.toBeInTheDocument();
      expect(container.querySelector('h1 svg[data-motion="enter"]')).toBeInTheDocument();
    });

    it("lists every remembered workspace on the start screen, without its folders", async () => {
      const { capability } = twoWorkspaces(null);
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      expect(await screen.findByRole("heading", { name: "Recent workspaces" })).toBeInTheDocument();
      const research = await screen.findByRole("button", { name: "Research" });
      expect(research).not.toHaveAccessibleDescription(/notes/);
      expect(screen.getByRole("button", { name: "Work" })).not.toHaveAccessibleDescription(/sources/);
      expect(capability.restoreFolder).not.toHaveBeenCalledWith(expect.anything(), { interactive: true });
    });

    it("removes a workspace from Recent on the start screen at once, and opening it puts it back", async () => {
      const user = userEvent.setup();
      const { capability } = twoWorkspaces(null);
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      await user.click(await screen.findByRole("button", { name: 'Remove "Work" from Recent' }));

      expect(screen.queryByRole("button", { name: "Work" })).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(storedWorkspaces()).toHaveLength(2);
      expect(capability.forgetFolder).not.toHaveBeenCalled();

      await user.keyboard("{Control>},{/Control}");
      const settings = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(settings).getByRole("button", { name: "Work" }));
      await user.click(await within(settings).findByRole("button", { name: "Open" }));

      await user.click(await screen.findByRole("button", { name: "Work" }));
      expect(await screen.findByRole("option", { name: "Work" })).toBeChecked();
      expect(storedWorkspaces().find((workspace) => workspace.id === "w2")?.hiddenFromRecent).toBeUndefined();
    });

    describe("workspaces in Settings", () => {
      /** Opens Settings, at the open workspace's page, or at Appearance with none open. */
      async function openSettings(user: ReturnType<typeof userEvent.setup>) {
        await user.keyboard("{Control>},{/Control}");
        return screen.findByRole("region", { name: "Settings" });
      }

      function navigation(page: HTMLElement) {
        return within(within(page).getByRole("navigation", { name: "Settings sections" }));
      }

      function switcherButton() {
        return screen.getAllByRole("button").find((button) => button.getAttribute("aria-haspopup") === "listbox");
      }

      it("lists every workspace by name in the navigation, opening at the open one's page", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();

        const page = await openSettings(user);
        const nav = navigation(page);

        expect(within(page).getByRole("heading", { name: "Research" })).toBeInTheDocument();
        expect(nav.getByRole("button", { name: "Research" })).toHaveAttribute("aria-current", "page");
        // Its page shows, so it has no folder list; Work's one folder is named unlike it, so it has one.
        expect(nav.getByRole("button", { name: "Research" })).toHaveAccessibleDescription("Open");
        await waitFor(() => expect(nav.getByRole("button", { name: "Work" })).toHaveAccessibleDescription("sources"));
        // Looking up a folder for the navigation never asks for permission.
        expect(capability.restoreFolder).not.toHaveBeenCalledWith("sources", { interactive: true });
      });

      it("changes a workspace that isn't open without opening it", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);

        await user.click(within(page).getByRole("button", { name: "Work" }));
        const name = await within(page).findByRole("textbox", { name: "Name" });
        await waitFor(() => expect(name).toBeEnabled());
        await user.clear(name);
        await user.type(name, "Job");

        expect(storedWorkspaces().find((workspace) => workspace.id === "w2")?.name).toBe("Job");
        expect(switcherButton()).toHaveAccessibleName("Research");
        expect(navigation(page).getByRole("button", { name: "Job" })).toHaveAttribute("aria-current", "page");
      });

      it("shows the same workspace's page after a reload", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        const { unmount } = render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);
        await user.click(within(page).getByRole("button", { name: "Work" }));
        await within(page).findByRole("heading", { name: "Work" });
        unmount();

        render(<App adapter={{ platform: "web", workspace: capability }} />);
        const again = await screen.findByRole("region", { name: "Settings" });
        expect(await within(again).findByRole("heading", { name: "Work" })).toBeInTheDocument();
        expect(navigation(again).getByRole("button", { name: "Work" })).toHaveAttribute("aria-current", "page");
        // Research, the last workspace, still reopens behind Settings.
        expect(switcherButton()).toHaveAccessibleName("Research");
      });

      it("opens a workspace from its page and closes Settings", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);

        await user.click(within(page).getByRole("button", { name: "Work" }));
        await user.click(await within(page).findByRole("button", { name: "Open" }));

        await waitFor(() => expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument());
        expect(switcherButton()).toHaveAccessibleName("Work");
      });

      it("creates a workspace from a folder that already is one, and shows its page without opening it", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        vi.mocked(capability.pickFolder).mockResolvedValueOnce(null).mockResolvedValueOnce(NOTES_FOLDER);
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);

        await user.click(within(page).getByRole("button", { name: "New Workspace…" }));
        expect(storedWorkspaces()).toHaveLength(2);
        await user.click(within(page).getByRole("button", { name: "New Workspace…" }));

        expect(await within(page).findByRole("heading", { name: "notes" })).toBeInTheDocument();
        expect(within(page).getByRole("button", { name: "Open" })).toBeInTheDocument();
        expect(
          storedWorkspaces()
            .map((workspace) => workspace.name)
            .toSorted(),
        ).toEqual(["Research", "Work", "notes"]);
        expect(switcherButton()).toHaveAccessibleName("Research");
      });

      it("deletes the open workspace after asking, closing it and forgetting the folders no workspace holds", async () => {
        const user = userEvent.setup();
        const { capability, folder } = twoWorkspaces();
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);

        await user.click(within(page).getByRole("button", { name: "Delete" }));
        const dialog = await screen.findByRole("dialog", { name: 'Delete "Research"?' });
        expect(dialog).toHaveTextContent(
          "Vista forgets this workspace and its tabs. Your folders and files aren't changed.",
        );
        await user.click(within(dialog).getByRole("button", { name: "Delete" }));

        // The next workspace by name shows in its place, and focus goes to its item.
        expect(await within(page).findByRole("heading", { name: "Work" })).toBeInTheDocument();
        await waitFor(() => expect(navigation(page).getByRole("button", { name: "Work" })).toHaveFocus());
        expect(navigation(page).queryByRole("button", { name: "Research" })).not.toBeInTheDocument();
        expect(switcherButton()).toHaveAccessibleName("No workspace");
        expect(storedWorkspaces().map((workspace) => workspace.id)).toEqual(["w2"]);
        expect(capability.forgetFolder).toHaveBeenCalledWith("notes");
        expect(folder("notes").textOf("a.txt")).toBe(PLAIN_TEXT);
      });

      it("shows Appearance once the last workspace is deleted", async () => {
        const user = userEvent.setup();
        render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
        await openFolderFromWelcome(user);
        const page = await openSettings(user);

        await user.click(within(page).getByRole("button", { name: "Delete" }));
        await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));

        expect(await within(page).findByRole("radiogroup", { name: "Scheme" })).toBeInTheDocument();
        expect(navigation(page).getByRole("button", { name: "Appearance" })).toHaveAttribute("aria-current", "page");
        expect(storedWorkspaces()).toEqual([]);
      });

      it("deletes a workspace that isn't open, showing the one before it when it was last by name", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);
        await user.click(within(page).getByRole("button", { name: "Work" }));

        await user.click(await within(page).findByRole("button", { name: "Delete" }));
        await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));

        expect(await within(page).findByRole("heading", { name: "Research" })).toBeInTheDocument();
        expect(switcherButton()).toHaveAccessibleName("Research");
        expect(storedWorkspaces().map((workspace) => workspace.id)).toEqual(["w1"]);
        expect(localStorage.getItem("vista.session.w2")).toBeNull();
      });

      it("doesn't open a workspace deleted while its folders are read", async () => {
        const user = userEvent.setup();
        const { capability, folder } = twoWorkspaces();
        let releaseRead = () => {};
        const read = new Promise<void>((resolve) => {
          releaseRead = resolve;
        });
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        capability.readTree.mockImplementation(async (target) => {
          if (target.id === "sources") {
            await read;
          }
          return folder(target.id).readTree(target);
        });
        const page = await openSettings(user);
        await user.click(within(page).getByRole("button", { name: "Work" }));

        await user.click(await within(page).findByRole("button", { name: "Open" }));
        await waitFor(() => expect(capability.readTree).toHaveBeenCalledWith(SOURCES_FOLDER));
        await user.click(within(page).getByRole("button", { name: "Delete" }));
        await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
        await waitFor(() => expect(storedWorkspaces().map((workspace) => workspace.id)).toEqual(["w1"]));
        releaseRead();

        // The held read finishes, and the open it was part of settles.
        await waitFor(() => expect(capability.readTree).toHaveResolvedTimes(2));
        await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
        expect(switcherButton()).toHaveAccessibleName("Research");
        expect(screen.getByRole("region", { name: "Settings" })).toBeInTheDocument();
        expect(localStorage.getItem("vista.session.w2")).toBeNull();
      });

      it("keeps the open workspace's page when a page left before it finished reading fails", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        let failRead = () => {};
        const gate = new Promise<void>((resolve) => {
          failRead = resolve;
        });
        capability.restoreFolder.mockImplementation(async (id) => {
          if (id === "sources") {
            await gate;
            throw new Error("The folder can't be read.");
          }
          return { status: "restored", folder: NOTES_FOLDER };
        });
        const page = await openSettings(user);

        await user.click(navigation(page).getByRole("button", { name: "Work" }));
        await waitFor(() => expect(capability.restoreFolder).toHaveBeenCalledWith("sources", { interactive: false }));
        await user.click(navigation(page).getByRole("button", { name: "Research" }));
        failRead();

        await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
        expect(within(page).getByRole("heading", { name: "Research" })).toBeInTheDocument();
        expect(screen.queryByText("The folder can't be read.")).not.toBeInTheDocument();
      });

      it("opens a workspace made from a folder picked through the browser's folder input, in the same run", async () => {
        const user = userEvent.setup();
        const picked: WorkspaceFolder = { ...SOURCES_FOLDER, accessMode: "fallback" };
        const { capability } = createFoldersCapability([
          { folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } },
          { folder: picked, files: { "plan.txt": PLAIN_TEXT } },
        ]);
        // The host can't remember a folder picked this way.
        capability.restoreFolder.mockImplementation(async (id) =>
          id === "notes" ? { status: "restored", folder: NOTES_FOLDER } : { status: "none" },
        );
        vi.mocked(capability.pickFolder).mockResolvedValueOnce(picked);
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);

        await user.click(within(page).getByRole("button", { name: "New Workspace…" }));
        await user.click(await within(page).findByRole("button", { name: "Open" }));

        await waitFor(() => expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument());
        expect(switcherButton()).toHaveAccessibleName("sources");
        expect(await within(await findExplorerPanel()).findByRole("button", { name: "plan.txt" })).toBeInTheDocument();
      });

      it("says so when a workspace's folders can't be found as it opens", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        capability.restoreFolder.mockImplementation(async (id) =>
          id === "notes" ? { status: "restored", folder: NOTES_FOLDER } : { status: "none" },
        );
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);
        await user.click(within(page).getByRole("button", { name: "Work" }));

        await user.click(await within(page).findByRole("button", { name: "Open" }));

        expect(
          await screen.findByText('Couldn\'t reopen "Work". Its folders may have been moved or deleted.'),
        ).toBeInTheDocument();
        expect(switcherButton()).toHaveAccessibleName("Research");
      });

      it("shows a folder added on a workspace's page in its item in the navigation", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        vi.mocked(capability.pickFolder).mockResolvedValueOnce(NOTES_FOLDER);
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);
        await user.click(within(page).getByRole("button", { name: "Work" }));

        await user.click(await within(page).findByRole("button", { name: "Add Folder to Workspace" }));
        await within(page).findByRole("button", { name: 'Remove "notes" from the workspace' });
        await user.click(navigation(page).getByRole("button", { name: "Research" }));

        expect(navigation(page).getByRole("button", { name: "Work" })).toHaveAccessibleDescription(/sources.*notes/);
      });

      it("keeps the open workspace's folders expanded when a folder it shares leaves another workspace", async () => {
        const user = userEvent.setup();
        const { capability } = createFoldersCapability([
          { folder: NOTES_FOLDER, files: { "docs/b.txt": PLAIN_TEXT } },
          { folder: SOURCES_FOLDER, files: { "plan.txt": PLAIN_TEXT } },
        ]);
        localStorage.setItem(
          "vista.workspaces",
          JSON.stringify({
            version: 1,
            lastWorkspaceId: "w1",
            workspaces: [
              { id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 2 },
              { id: "w2", name: "Work", folderIds: ["sources", "notes"], lastOpenedAt: 1 },
            ],
          }),
        );
        localStorage.setItem(
          "vista.session.w1",
          JSON.stringify({ version: 1, tabs: [], activeIndex: -1, expanded: { notes: ["docs"] } }),
        );
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        const explorer = await findExplorerPanel();
        expect(await within(explorer).findByRole("button", { name: "b.txt" })).toBeInTheDocument();
        const page = await openSettings(user);
        await user.click(within(page).getByRole("button", { name: "Work" }));

        await user.click(await within(page).findByRole("button", { name: 'Remove "notes" from the workspace' }));
        await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" }));
        await waitFor(() =>
          expect(storedWorkspaces().find((workspace) => workspace.id === "w2")?.folderIds).toEqual(["sources"]),
        );
        await user.click(within(page).getByRole("button", { name: "Close Settings" }));

        expect(await within(await findExplorerPanel()).findByRole("button", { name: "b.txt" })).toBeInTheDocument();
        expect(JSON.parse(localStorage.getItem("vista.session.w1")!).expanded).toEqual({ notes: ["docs"] });
      });

      it("keeps a workspace when deleting it is cancelled", async () => {
        const user = userEvent.setup();
        const { capability } = twoWorkspaces();
        render(<App adapter={{ platform: "web", workspace: capability }} />);
        await findExplorerPanel();
        const page = await openSettings(user);
        await user.click(within(page).getByRole("button", { name: "Work" }));

        await user.click(await within(page).findByRole("button", { name: "Delete" }));
        await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));

        expect(storedWorkspaces()).toHaveLength(2);
        expect(capability.forgetFolder).not.toHaveBeenCalled();
      });

      describe("a home folder that holds another workspace's details", () => {
        /** Research is kept in `notes`; Copy is a second workspace of `notes`, kept on the device. */
        function sharedNotes(text = JSON.stringify({ version: 1, name: "Research", folders: ["."] })) {
          const setup = createFoldersCapability([
            { folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT, ".vista/workspace.json": text } },
          ]);
          localStorage.setItem(
            "vista.workspaces",
            JSON.stringify({
              version: 1,
              lastWorkspaceId: null,
              workspaces: [
                {
                  id: "w1",
                  name: "Research",
                  folderIds: ["notes"],
                  storage: "folder",
                  locations: { ".": "notes" },
                  lastOpenedAt: 2,
                },
                { id: "w2", name: "Copy", folderIds: ["notes"], lastOpenedAt: 1 },
              ],
            }),
          );
          return setup;
        }

        async function chooseInFolder(user: ReturnType<typeof userEvent.setup>) {
          const page = await openSettings(user);
          await user.click(await within(page).findByRole("button", { name: "Copy" }));
          await user.click(await within(page).findByRole("radio", { name: "In notes/.vista" }));
          return page;
        }

        it("replaces them only after asking, and the workspace that held them keeps its details here", async () => {
          const user = userEvent.setup();
          const { capability, folder } = sharedNotes();
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          await chooseInFolder(user);

          const dialog = await screen.findByRole("dialog", { name: '"notes" already holds the details of "Research"' });
          expect(dialog).toHaveTextContent(
            'Replacing them changes that workspace on every device that opens this folder. On this device, "Research" keeps its details here.',
          );
          await user.click(within(dialog).getByRole("button", { name: "Replace" }));

          await waitFor(() =>
            expect(JSON.parse(folder("notes").textOf(".vista/workspace.json")!)).toMatchObject({ name: "Copy" }),
          );
          expect(storedWorkspaces().map(({ id, storage }) => ({ id, storage }))).toEqual([
            { id: "w1", storage: "device" },
            { id: "w2", storage: "folder" },
          ]);
        });

        it("writes nothing when the user keeps the details on this device", async () => {
          const user = userEvent.setup();
          const text = JSON.stringify({ version: 1, name: "Research", folders: ["."] });
          const { capability, folder } = sharedNotes(text);
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          const page = await chooseInFolder(user);

          const dialog = await screen.findByRole("dialog");
          await user.click(within(dialog).getByRole("button", { name: "Keep on This Device" }));

          expect(within(page).getByRole("radio", { name: "On this device" })).toBeChecked();
          expect(folder("notes").textOf(".vista/workspace.json")).toBe(text);
          expect(storedWorkspaces().map(({ storage }) => storage ?? "device")).toEqual(["folder", "device"]);
        });

        it("never replaces a file it can't read", async () => {
          const user = userEvent.setup();
          const text = JSON.stringify({ version: 2, name: "Research" });
          const { capability, folder } = sharedNotes(text);
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          await chooseInFolder(user);

          expect(
            await findToast(
              '"notes" holds workspace details this version of Vista can\'t read, so these stay on this device.',
            ),
          ).toBeInTheDocument();
          expect(folder("notes").textOf(".vista/workspace.json")).toBe(text);
        });

        it("disables the page of a workspace whose file it can't read, and still deletes it", async () => {
          const user = userEvent.setup();
          const text = JSON.stringify({ version: 2, name: "Research" });
          const { capability } = sharedNotes(text);
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          const page = await openSettings(user);

          await user.click(await within(page).findByRole("button", { name: "Research" }));

          expect(
            await within(page).findByText(
              "\"notes\" holds workspace details this version of Vista can't read, so they can't be changed here.",
            ),
          ).toBeInTheDocument();
          expect(within(page).getByRole("textbox", { name: "Name" })).toBeDisabled();
          expect(within(page).getByRole("button", { name: "Delete" })).toBeEnabled();
        });
      });

      describe("a slow step overtaken by a newer action", () => {
        const EXTRA_FOLDER: WorkspaceFolder = { id: "extra", name: "extra", rootPath: "/extra" };
        const FILE = ".vista/workspace.json";

        function held() {
          let release = () => {};
          const promise = new Promise<void>((resolve) => {
            release = resolve;
          });
          return { promise, release: () => release() };
        }

        function storeWorkspaces(lastWorkspaceId: string | null, workspaces: object[]) {
          localStorage.setItem("vista.workspaces", JSON.stringify({ version: 1, lastWorkspaceId, workspaces }));
        }

        async function settle() {
          await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
        }

        async function openFromSwitcher(user: ReturnType<typeof userEvent.setup>, name: string) {
          await user.click(switcherButton()!);
          await user.click(await screen.findByRole("option", { name }));
          await waitFor(() => expect(switcherButton()).toHaveAccessibleName(name));
        }

        it("keeps a workspace opened while an earlier open still read its folders", async () => {
          const user = userEvent.setup();
          const { capability, folder } = twoWorkspaces(null);
          const read = held();
          capability.readTree.mockImplementation(async (target) => {
            if (target.id === "sources") {
              await read.promise;
            }
            return folder(target.id).readTree(target);
          });
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          const page = await openSettings(user);
          await user.click(await navigation(page).findByRole("button", { name: "Work" }));
          await user.click(await within(page).findByRole("button", { name: "Open" }));
          await waitFor(() => expect(capability.readTree).toHaveBeenCalledWith(SOURCES_FOLDER));

          await openFromSwitcher(user, "Research");
          read.release();

          await waitFor(() => expect(capability.readTree).toHaveResolvedTimes(2));
          await settle();
          expect(switcherButton()).toHaveAccessibleName("Research");
        });

        it("says nothing of an unreadable file when a newer open took over while it was read", async () => {
          const user = userEvent.setup();
          const { capability, folder } = createFoldersCapability([
            { folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } },
            { folder: SOURCES_FOLDER, files: { "plan.txt": PLAIN_TEXT, [FILE]: "not json" } },
          ]);
          storeWorkspaces("w1", [
            { id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 3 },
            { id: "w2", name: "Work", folderIds: ["sources"], storage: "folder", locations: { ".": "sources" } },
            { id: "w3", name: "Other", folderIds: ["notes"], lastOpenedAt: 1 },
          ]);
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          await findExplorerPanel();
          const read = held();
          capability.stat.mockImplementation(async (target, path) => {
            if (target.id === "sources") {
              await read.promise;
            }
            return folder(target.id).stat(target, path);
          });
          const page = await openSettings(user);
          await user.click(await navigation(page).findByRole("button", { name: "Work" }));
          await user.click(await within(page).findByRole("button", { name: "Open" }));
          await waitFor(() => expect(capability.stat).toHaveBeenCalledWith(SOURCES_FOLDER, FILE));

          await openFromSwitcher(user, "Other");
          read.release();

          await settle();
          expect(switcherButton()).toHaveAccessibleName("Other");
          expect(screen.queryByText(/has workspace details this version of Vista can't read/)).not.toBeInTheDocument();
          expect(capability.readTree).not.toHaveBeenCalledWith(SOURCES_FOLDER);
        });

        it("doesn't open a workspace deleted while another's workspace file is written", async () => {
          const user = userEvent.setup();
          const { capability, folder } = createFoldersCapability([
            {
              folder: NOTES_FOLDER,
              files: { "a.txt": PLAIN_TEXT, [FILE]: JSON.stringify({ version: 1, name: "Research", folders: ["."] }) },
            },
            { folder: SOURCES_FOLDER, files: { "plan.txt": PLAIN_TEXT } },
          ]);
          storeWorkspaces("w1", [
            { id: "w1", name: "Research", folderIds: ["notes"], storage: "folder", locations: { ".": "notes" } },
            { id: "w2", name: "Work", folderIds: ["sources"], lastOpenedAt: 1 },
          ]);
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          await findExplorerPanel();
          await settle();
          const write = held();
          capability.writeFile.mockImplementation(async (target, path, bytes, options) => {
            if (path === FILE) {
              await write.promise;
            }
            return folder(target.id).writeFile(target, path, bytes, options);
          });
          const read = held();
          capability.readTree.mockImplementation(async (target) => {
            if (target.id === "sources") {
              await read.promise;
            }
            return folder(target.id).readTree(target);
          });
          const page = await openSettings(user);
          await user.type(within(page).getByRole("textbox", { name: "Name" }), "!");
          await waitFor(() => expect(capability.writeFile).toHaveBeenCalledWith(NOTES_FOLDER, FILE, expect.anything()));

          await user.click(navigation(page).getByRole("button", { name: "Work" }));
          await user.click(await within(page).findByRole("button", { name: "Open" }));
          await waitFor(() => expect(capability.readTree).toHaveBeenCalledWith(SOURCES_FOLDER));
          await user.click(within(page).getByRole("button", { name: "Delete" }));
          await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
          read.release();
          await settle();
          write.release();

          await waitFor(() => expect(storedWorkspaces().map((workspace) => workspace.id)).toEqual(["w1"]));
          await settle();
          expect(switcherButton()).toHaveAccessibleName("Research!");
          expect(localStorage.getItem("vista.session.w2")).toBeNull();
        });

        it("keeps the changes made to a workspace opened while its page still read its file", async () => {
          const user = userEvent.setup();
          const { capability, folder } = createFoldersCapability([
            {
              folder: SOURCES_FOLDER,
              files: {
                "plan.txt": PLAIN_TEXT,
                [FILE]: JSON.stringify({ version: 1, name: "Work", folders: [".", "../notes"] }),
              },
            },
            { folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } },
            { folder: EXTRA_FOLDER, files: { "e.txt": PLAIN_TEXT } },
          ]);
          storeWorkspaces(null, [
            {
              id: "w2",
              name: "Work",
              folderIds: ["sources", "notes"],
              storage: "folder",
              locations: { ".": "sources", "../notes": "notes" },
              lastOpenedAt: 1,
            },
          ]);
          const restore = held();
          const restoreFolder = capability.restoreFolder.getMockImplementation()!;
          capability.restoreFolder.mockImplementation(async (id, options) => {
            if (id === "notes" && !options?.interactive) {
              await restore.promise;
            }
            return restoreFolder(id, options);
          });
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          const page = await openSettings(user);
          await user.click(await navigation(page).findByRole("button", { name: "Work" }));
          await waitFor(() => expect(capability.readFile).toHaveBeenCalledWith(SOURCES_FOLDER, FILE));

          await openFromSwitcher(user, "Work");
          await user.click(await within(page).findByRole("radio", { name: "On this device" }));
          await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete File" }));
          await waitFor(() => expect(storedWorkspaces()[0]?.storage).toBe("device"));
          vi.mocked(capability.pickFolder).mockResolvedValueOnce(EXTRA_FOLDER);
          await user.click(within(page).getByRole("button", { name: "Add Folder to Workspace" }));
          await waitFor(() => expect(storedWorkspaces()[0]?.folderIds).toEqual(["sources", "notes", "extra"]));
          restore.release();

          await settle();
          expect(storedWorkspaces()[0]).toMatchObject({ storage: "device", folderIds: ["sources", "notes", "extra"] });
          expect(folder("sources").textOf(FILE)).toBeUndefined();
        });

        /**
         * Research keeps its details in `notes`; Copy, a second workspace of `notes`, starts taking that
         * file over, and its write is held. Research is open unless `lastWorkspaceId` says otherwise.
         */
        async function startTakeover(user: ReturnType<typeof userEvent.setup>, lastWorkspaceId = "w1") {
          const { capability, folder } = createFoldersCapability([
            {
              folder: NOTES_FOLDER,
              files: { "a.txt": PLAIN_TEXT, [FILE]: JSON.stringify({ version: 1, name: "Research", folders: ["."] }) },
            },
          ]);
          storeWorkspaces(lastWorkspaceId, [
            { id: "w1", name: "Research", folderIds: ["notes"], storage: "folder", locations: { ".": "notes" } },
            { id: "w2", name: "Copy", folderIds: ["notes"], lastOpenedAt: 1 },
          ]);
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          await findExplorerPanel();
          await settle();
          const write = held();
          capability.writeFile.mockImplementation(async (target, path, bytes, options) => {
            if (path === FILE) {
              await write.promise;
            }
            return folder(target.id).writeFile(target, path, bytes, options);
          });
          const page = await openSettings(user);
          await user.click(navigation(page).getByRole("button", { name: "Copy" }));
          await user.click(await within(page).findByRole("radio", { name: "In notes/.vista" }));
          await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Replace" }));
          await waitFor(() => expect(capability.writeFile).toHaveBeenCalledWith(NOTES_FOLDER, FILE, expect.anything()));
          return { capability, folder, write, page };
        }

        it("doesn't let another workspace's queued write land in a workspace file it takes over", async () => {
          const user = userEvent.setup();
          const { folder, write, page } = await startTakeover(user);

          await user.click(navigation(page).getByRole("button", { name: "Research" }));
          await user.type(within(page).getByRole("textbox", { name: "Name" }), "!");
          write.release();

          await waitFor(() =>
            expect(Object.fromEntries(storedWorkspaces().map(({ id, storage }) => [id, storage]))).toEqual({
              w1: "device",
              w2: "folder",
            }),
          );
          await settle();
          expect(JSON.parse(folder("notes").textOf(FILE)!)).toMatchObject({ name: "Copy" });
        });

        it("keeps a page read waiting behind a takeover from applying the new owner's file", async () => {
          const user = userEvent.setup();
          const { folder, write, page } = await startTakeover(user, "w2");

          await user.click(navigation(page).getByRole("button", { name: "Research" }));
          write.release();

          await waitFor(() => expect(within(page).getByRole("radio", { name: "On this device" })).toBeChecked());
          await settle();
          expect(Object.fromEntries(storedWorkspaces().map(({ id, storage }) => [id, storage]))).toEqual({
            w1: "device",
            w2: "folder",
          });
          expect(JSON.parse(folder("notes").textOf(FILE)!)).toMatchObject({ name: "Copy" });
        });

        it("doesn't delete a workspace file another workspace took over while the deletion waited", async () => {
          const user = userEvent.setup();
          const { folder, write, page } = await startTakeover(user);

          await user.click(navigation(page).getByRole("button", { name: "Research" }));
          await user.click(await within(page).findByRole("radio", { name: "On this device" }));
          await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete File" }));
          write.release();

          await waitFor(() => expect(storedWorkspaces().find(({ id }) => id === "w2")?.storage).toBe("folder"));
          await settle();
          expect(JSON.parse(folder("notes").textOf(FILE)!)).toMatchObject({ name: "Copy" });
        });

        it("reads the tree of a folder added on a page whose workspace opened meanwhile", async () => {
          const user = userEvent.setup();
          const { capability } = createFoldersCapability([
            ...storedFolders(),
            { folder: EXTRA_FOLDER, files: { "e.txt": PLAIN_TEXT } },
          ]);
          storeWorkspaces(null, [
            { id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 2 },
            { id: "w2", name: "Work", folderIds: ["sources"], lastOpenedAt: 1 },
          ]);
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          const page = await openSettings(user);
          await user.click(await navigation(page).findByRole("button", { name: "Work" }));
          const add = await within(page).findByRole("button", { name: "Add Folder to Workspace" });
          await waitFor(() => expect(add).toBeEnabled());
          const check = held();
          capability.relate.mockImplementation(async () => {
            await check.promise;
            return "separate";
          });
          vi.mocked(capability.pickFolder).mockResolvedValueOnce(EXTRA_FOLDER);
          await user.click(add);
          await waitFor(() => expect(capability.relate).toHaveBeenCalled());

          await openFromSwitcher(user, "Work");
          check.release();

          await waitFor(() => expect(capability.readTree).toHaveBeenCalledWith(EXTRA_FOLDER));
        });

        it("doesn't read a page the user left while its folder access was asked for", async () => {
          const user = userEvent.setup();
          const { capability } = createFoldersCapability([
            { folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } },
            {
              folder: SOURCES_FOLDER,
              files: { "plan.txt": PLAIN_TEXT, [FILE]: JSON.stringify({ version: 1, name: "Work", folders: ["."] }) },
            },
          ]);
          storeWorkspaces(null, [
            { id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 2 },
            { id: "w2", name: "Work", folderIds: ["sources"], storage: "folder", locations: { ".": "sources" } },
          ]);
          const access = held();
          capability.restoreFolder.mockImplementation(async (id, options) => {
            if (id !== "sources") {
              return { status: "restored", folder: NOTES_FOLDER };
            }
            if (!options?.interactive) {
              return { status: "needs-permission", name: "sources" };
            }
            await access.promise;
            return { status: "restored", folder: SOURCES_FOLDER };
          });
          render(<App adapter={{ platform: "web", workspace: capability }} />);
          const page = await openSettings(user);
          await user.click(await navigation(page).findByRole("button", { name: "Work" }));
          await user.click(await within(page).findByRole("button", { name: "Allow Access" }));
          await waitFor(() => expect(capability.restoreFolder).toHaveBeenCalledWith("sources", { interactive: true }));

          await user.click(navigation(page).getByRole("button", { name: "Research" }));
          expect(await within(page).findByRole("heading", { name: "Research" })).toBeInTheDocument();
          access.release();

          await settle();
          expect(within(page).getByRole("heading", { name: "Research" })).toBeInTheDocument();
          expect(capability.stat).not.toHaveBeenCalledWith(SOURCES_FOLDER, FILE);
        });
      });
    });
  });

  describe("sessions", () => {
    const SESSION_KEY = "vista.session.w1";

    function sessionFolders(): StoredFolder[] {
      return [
        {
          folder: NOTES_FOLDER,
          files: { "a.txt": PLAIN_TEXT, "docs/guide.md": README_CONTENT },
          tree: [
            { id: "a.txt", name: "a.txt", path: "a.txt", kind: "file", extension: "txt" },
            {
              id: "docs",
              name: "docs",
              path: "docs",
              kind: "directory",
              children: [
                { id: "docs/guide.md", name: "guide.md", path: "docs/guide.md", kind: "file", extension: "md" },
              ],
            },
          ],
        },
        { folder: SOURCES_FOLDER, files: { "plan.txt": PLAIN_TEXT } },
      ];
    }

    function storeSession(tabs: { folderId: string; path: string; viewMode: string }[], activeIndex: number) {
      localStorage.setItem(
        SESSION_KEY,
        JSON.stringify({ version: 1, tabs, activeIndex, expanded: { notes: ["docs"] } }),
      );
    }

    function tabNames(): string[] {
      return screen.getAllByRole("tab").map((tab) => tab.textContent ?? "");
    }

    it("reopens the tabs in order with the active one, view modes, and expanded folders", async () => {
      const user = userEvent.setup();
      storeSession(
        [
          { folderId: "notes", path: "a.txt", viewMode: "raw" },
          { folderId: "notes", path: "docs/guide.md", viewMode: "raw" },
          { folderId: "sources", path: "plan.txt", viewMode: "raw" },
        ],
        2,
      );
      const { capability } = createFoldersCapability(sessionFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      expect(await screen.findByRole("textbox", { name: "Raw text content of plan.txt" })).toBeInTheDocument();
      expect(tabNames().map((name) => name.split(/\W/)[0])).toEqual(["a", "guide", "plan"]);
      expect(within(explorerPanel()).getByRole("button", { name: "docs", expanded: true })).toBeInTheDocument();
      // A tab's file is read when the tab is first shown.
      expect(capability.readFile).not.toHaveBeenCalledWith(NOTES_FOLDER, "docs/guide.md");

      await user.click(getTab("guide.md"));

      expect(await screen.findByRole("textbox", { name: "Raw text content of guide.md" })).toBeInTheDocument();
    });

    it("saves a moved tab's place in the session", async () => {
      const user = userEvent.setup();
      storeSession(
        [
          { folderId: "notes", path: "a.txt", viewMode: "raw" },
          { folderId: "sources", path: "plan.txt", viewMode: "raw" },
        ],
        1,
      );
      const { capability } = createFoldersCapability(sessionFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await screen.findByRole("textbox", { name: "Raw text content of plan.txt" });

      await runFromPalette(user, "Tabs: Move Tab Left");

      await waitFor(() => {
        const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "{}");
        expect(session.tabs.map((tab: { path: string }) => tab.path)).toEqual(["plan.txt", "a.txt"]);
        expect(session.activeIndex).toBe(0);
      });
    });

    it("drops a tab whose file no longer exists and names it", async () => {
      storeSession(
        [
          { folderId: "notes", path: "gone.txt", viewMode: "raw" },
          { folderId: "notes", path: "a.txt", viewMode: "raw" },
        ],
        0,
      );
      const { capability } = createFoldersCapability(sessionFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      expect(await findToast('"gone.txt" from your last session no longer exists.')).toBeInTheDocument();
      expect(await screen.findByRole("textbox", { name: "Raw text content of a.txt" })).toBeInTheDocument();
      expect(tabNames()).toHaveLength(1);
    });

    it("counts the tabs it drops when several files no longer exist", async () => {
      storeSession(
        [
          { folderId: "notes", path: "gone.txt", viewMode: "raw" },
          { folderId: "sources", path: "lost.txt", viewMode: "raw" },
        ],
        0,
      );
      const { capability } = createFoldersCapability(sessionFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      expect(await findToast("2 files from your last session no longer exist.")).toBeInTheDocument();
      expect(screen.queryAllByRole("tab")).toHaveLength(0);
    });

    it("closes a restored tab whose file is deleted before it is shown", async () => {
      const user = userEvent.setup();
      storeSession(
        [
          { folderId: "notes", path: "a.txt", viewMode: "raw" },
          { folderId: "sources", path: "plan.txt", viewMode: "raw" },
        ],
        0,
      );
      const { capability, folder } = createFoldersCapability(sessionFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await screen.findByRole("textbox", { name: "Raw text content of a.txt" });

      folder("sources").deleteExternally("plan.txt");
      await user.click(getTab("plan.txt"));

      expect(await findToast('"plan.txt" no longer exists. It may have been moved or deleted.')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole("tab", { name: /^plan\.txt/ })).not.toBeInTheDocument());
    });

    it("remembers the open tabs, the active one, and the expanded folders", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability(sessionFolders());
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      await user.click((await findFileRows("plan.txt"))[0]!);
      await user.click(within(explorerPanel()).getByRole("button", { name: "docs" }));
      await user.click(await within(await findExplorerPanel()).findByRole("button", { name: "guide.md" }));
      await user.click(await screen.findByRole("button", { name: "Raw" }));
      await user.click(getTab("plan.txt"));

      await waitFor(() =>
        expect(JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null")).toEqual({
          version: 1,
          tabs: [
            { folderId: "sources", path: "plan.txt", viewMode: "raw" },
            { folderId: "notes", path: "docs/guide.md", viewMode: "raw" },
          ],
          activeIndex: 0,
          expanded: { notes: ["docs"] },
        }),
      );
    });

    it("keeps the stored session until it has been restored", async () => {
      storeSession([{ folderId: "notes", path: "a.txt", viewMode: "raw" }], 0);
      const stored = localStorage.getItem(SESSION_KEY);
      const { capability, folder } = createFoldersCapability(sessionFolders());
      // Restoring checks each tab's file first; this check never finishes.
      capability.stat = vi.fn((target: WorkspaceFolder, path: string) =>
        path === "a.txt" ? new Promise<never>(() => {}) : folder(target.id).stat(target, path),
      );
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");

      expect(localStorage.getItem(SESSION_KEY)).toBe(stored);
    });
  });

  describe("tabs row", () => {
    it("ends with the active file's view switch and Find, with no header above the document", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await screen.findByRole("heading", { name: "Hello Vista" });

      const actions = screen.getByRole("group", { name: "Document actions" });
      const tabs = screen.getByRole("tablist", { name: "Open files" });
      expect(actions.parentElement).toBe(tabs.parentElement);
      expect(within(actions).getByRole("button", { name: "Rich text" })).toHaveAttribute("aria-pressed", "true");
      expect(within(actions).getByRole("button", { name: "Raw" })).toHaveAttribute("aria-pressed", "false");
      expect(within(actions).getByRole("button", { name: "Find" })).toBeInTheDocument();
      expect(within(actions).getAllByRole("button")).toHaveLength(3);
      expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).not.toBeInTheDocument();
      expect(screen.getByRole("main").querySelector("header")).toBeNull();
    });

    it("names the CSV views Table and Raw, and shows no switch for a format with one view", async () => {
      const user = userEvent.setup();
      render(
        <App
          adapter={{
            platform: "web",
            workspace: createMemoryWorkspace({ "data.csv": CSV_CONTENT, "notes.txt": PLAIN_TEXT }),
          }}
        />,
      );
      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));

      await user.click(await screen.findByText("data.csv"));
      const actions = screen.getByRole("group", { name: "Document actions" });
      expect(within(actions).getByRole("button", { name: "Table" })).toBeInTheDocument();
      await user.click(within(actions).getByRole("button", { name: "Raw" }));
      expect(await screen.findByRole("textbox", { name: /Raw text content of data\.csv/ })).toBeInTheDocument();

      await user.click(screen.getByText("notes.txt"));
      await screen.findByRole("textbox", { name: /Raw text content of notes\.txt/ });
      const textActions = screen.getByRole("group", { name: "Document actions" });
      expect(within(textActions).queryByRole("group", { name: "Document view mode" })).not.toBeInTheDocument();
      expect(within(textActions).getByRole("button", { name: "Find" })).toBeInTheDocument();
    });

    it("shows the editor settings gear only while the raw editor shows, and toggles a setting from it", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await screen.findByRole("heading", { name: "Hello Vista" });
      const actions = screen.getByRole("group", { name: "Document actions" });
      expect(within(actions).queryByRole("button", { name: "Editor settings" })).not.toBeInTheDocument();

      await user.click(within(actions).getByRole("button", { name: "Raw" }));
      await screen.findByRole("textbox", { name: /Raw text content of readme\.md/ });
      expect(document.querySelector(".cm-lineNumbers")).toBeInTheDocument();
      await user.click(await within(actions).findByRole("button", { name: "Editor settings" }));
      await user.click(
        within(screen.getByRole("menu", { name: "Editor settings" })).getByRole("menuitemcheckbox", {
          name: "Line numbers",
        }),
      );

      expect(document.querySelector(".cm-lineNumbers")).not.toBeInTheDocument();
      await user.click(within(actions).getByRole("button", { name: "Rich text" }));
      await waitFor(() =>
        expect(within(actions).queryByRole("button", { name: "Editor settings" })).not.toBeInTheDocument(),
      );
    });

    it("shows no view switch for a read-only file, which only opens raw", async () => {
      const user = userEvent.setup();
      // "café" in Windows-1252, which is not valid UTF-8.
      const mockWorkspace = createMemoryWorkspace(
        { "legacy.md": new Uint8Array([0x63, 0x61, 0x66, 0xe9]) },
        { tree: [{ id: "legacy.md", name: "legacy.md", path: "legacy.md", kind: "file", extension: "md" }] },
      );
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));
      await user.click(await screen.findByText("legacy.md"));
      await screen.findByRole("textbox", { name: /Raw text content of legacy\.md/i });

      const actions = screen.getByRole("group", { name: "Document actions" });
      expect(within(actions).queryByRole("group", { name: "Document view mode" })).not.toBeInTheDocument();
    });

    it("adds each tab's folder when two tabs share a file name, and shows the path bar's path in the tooltip", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMemoryWorkspace({ "docs/readme.md": "# Docs", "readme.md": "# Home" });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));
      const explorer = await findExplorerPanel();
      const [docsRow, homeRow] = await within(explorer).findAllByText("readme.md");
      await user.click(homeRow!);
      await screen.findByRole("heading", { name: "Home" });
      expect(screen.getByRole("tab", { name: "readme.md" })).toHaveAttribute("title", "My Notes / readme.md");

      await user.click(docsRow!);
      await screen.findByRole("heading", { name: "Docs" });
      expect(screen.getByRole("tab", { name: "readme.md · My Notes" })).toBeInTheDocument();
      const docsTab = screen.getByRole("tab", { name: "readme.md · docs" });
      expect(docsTab).toHaveAttribute("title", "My Notes / docs / readme.md");

      await user.click(screen.getByRole("button", { name: "Close readme.md · My Notes" }));
      expect(await screen.findByRole("tab", { name: "readme.md" })).toBe(docsTab);
    });

    it("covers the tabs with Settings and keeps them, with the document, until it closes", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await makeReadmeDirty(user);

      await user.keyboard("{Control>},{/Control}");
      const page = await screen.findByRole("region", { name: "Settings" });
      expect(
        within(within(page).getByRole("navigation", { name: "Settings sections" })).getByRole("button", {
          name: "My Notes",
        }),
      ).toHaveAttribute("aria-current", "page");
      expect(within(page).getByRole("heading", { name: "My Notes" })).toBeInTheDocument();
      expect(screen.getByRole("tablist", { name: "Open files", hidden: true })).not.toBeVisible();
      await user.keyboard("{Escape}");

      expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
      expect(getTab("readme.md")).toBeVisible();
      expect(rawEditorText(editor)).not.toBe(README_CONTENT);
    });

    it("closes Settings when a file is opened from the explorer", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.keyboard("{Control>},{/Control}");
      await screen.findByRole("region", { name: "Settings" });
      await user.click(screen.getByText("readme.md"));

      expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
      expect(await screen.findByRole("heading", { name: "Hello Vista" })).toBeInTheDocument();
    });
  });

  describe("tabs", () => {
    it("opens each selected file in its own tab and switches between them", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.click(screen.getByText("readme.md"));
      await user.click(screen.getByText("data.csv"));
      await user.click(screen.getByRole("button", { name: "Raw" }));

      expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["readme.md", "data.csv"]);
      expect(getTab("data.csv")).toHaveAttribute("aria-selected", "true");
      expect(rawEditorText(await screen.findByRole("textbox", { name: /Raw text content of data\.csv/i }))).toBe(
        CSV_CONTENT,
      );

      await user.click(getTab("readme.md"));

      expect(await screen.findByRole("heading", { name: "Hello Vista" })).toBeVisible();
    });

    it("moves the focused tab one place with Shift+Arrow keys, keeping it focused and active", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(screen.getByText("data.csv"));
      await user.click(getTab("readme.md"));
      getTab("readme.md").focus();

      await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
      expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["data.csv", "readme.md"]);
      expect(getTab("readme.md")).toHaveFocus();
      expect(getTab("readme.md")).toHaveAttribute("aria-selected", "true");

      // It stops at the end of the row.
      await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
      expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["data.csv", "readme.md"]);

      await user.keyboard("{Shift>}{ArrowLeft}{/Shift}");
      expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["readme.md", "data.csv"]);
      expect(getTab("readme.md")).toHaveFocus();
    });

    it("leaves focus alone on a later change after Shift+Arrow at the end of the row moved nothing", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      getTab("readme.md").focus();

      await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
      await user.click(screen.getByText("data.csv"));
      await waitFor(() => expect(getTab("data.csv")).toBeInTheDocument());

      expect(getTab("readme.md")).not.toHaveFocus();
    });

    it("moves the active tab with Move Tab Left and Move Tab Right in the palette", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(screen.getByText("data.csv"));

      await runFromPalette(user, "Tabs: Move Tab Left");
      expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["data.csv", "readme.md"]);

      await runFromPalette(user, "Tabs: Move Tab Right");
      expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["readme.md", "data.csv"]);
    });

    it("keeps unsaved edits in a tab while another file is opened, without asking", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);

      await user.click(screen.getByText("data.csv"));
      await user.click(screen.getByRole("button", { name: "Raw" }));
      await screen.findByRole("textbox", { name: /Raw text content of data\.csv/i });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      await user.click(getTab("readme.md"));

      expect(rawEditorText(screen.getByRole("textbox", { name: /Raw text content of readme\.md/i }))).toBe(
        EDITED_README_CONTENT,
      );
      expect(mockWorkspace.writeFile).not.toHaveBeenCalled();
    });

    it("remembers each tab's view mode", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(await screen.findByRole("button", { name: "Raw" }));
      await user.click(screen.getByText("data.csv"));
      await user.click(await screen.findByRole("button", { name: "Table" }));

      await user.click(getTab("readme.md"));

      expect(await screen.findByRole("textbox", { name: /Raw text content of readme\.md/i })).toBeInTheDocument();
    });

    it("closes a clean tab without asking and shows the neighboring tab", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(screen.getByText("data.csv"));

      await user.click(screen.getByRole("button", { name: "Close data.csv" }));

      // The tab closes after an await, so React renders the close in a later task that the click
      // may return before.
      await waitFor(() => expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["readme.md"]));
      expect(await screen.findByRole("heading", { name: "Hello Vista" })).toBeVisible();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("closes a tab with a middle click", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));

      fireEvent(getTab("readme.md"), new MouseEvent("auxclick", { bubbles: true, button: 1 }));

      await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());
    });

    it("closes the active tab with Alt+W on the web host", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));

      await user.keyboard("{Alt>}w{/Alt}");

      await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());
    });

    it("moves between tabs with the arrow keys", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(screen.getByText("data.csv"));
      getTab("data.csv").focus();

      await user.keyboard("{ArrowLeft}");

      expect(getTab("readme.md")).toHaveAttribute("aria-selected", "true");
      expect(getTab("readme.md")).toHaveFocus();
    });

    it("moves focus to the next active tab after closing a tab from the keyboard", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(screen.getByText("data.csv"));
      screen.getByRole("button", { name: "Close data.csv" }).focus();

      await user.keyboard("{Enter}");

      await waitFor(() => expect(getTab("readme.md")).toHaveFocus());
    });

    it("closes every tab inside a deleted folder", async () => {
      const user = userEvent.setup();
      const nestedTree: WorkspaceNode[] = [
        {
          id: "docs",
          name: "docs",
          path: "docs",
          kind: "directory",
          children: [
            { id: "docs/a.txt", name: "a.txt", path: "docs/a.txt", kind: "file", extension: "txt" },
            { id: "docs/b.txt", name: "b.txt", path: "docs/b.txt", kind: "file", extension: "txt" },
          ],
        },
        ...ROOT_TREE,
      ];
      render(
        <App
          adapter={{
            platform: "web",
            workspace: createMockWorkspaceCapability({ readTree: vi.fn().mockResolvedValue(nestedTree) }),
          }}
        />,
      );
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("docs"));
      await user.click(screen.getByText("a.txt"));
      await user.click(screen.getByText("b.txt"));
      await user.click(within(screen.getByRole("navigation", { name: "File Explorer" })).getByText("readme.md"));

      const explorer = screen.getByRole("navigation", { name: "File Explorer" });
      fireEvent.contextMenu(within(explorer).getByText("docs"));
      await user.click(screen.getByRole("menuitem", { name: "Delete" }));
      await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));

      expect(await screen.findByText("2 open files were deleted.")).toBeInTheDocument();
      // The toast can show before React renders the tabs closing, which happens after an await.
      await waitFor(() => expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["readme.md"]));
    });
  });

  // The rich text view reports an edit 200 ms after the last one, so each of these acts at once after an edit.
  describe("an edit in the rich text view that isn't reported yet", () => {
    const TASKS = { "tasks.md": "- [ ] pack", "other.md": "Other note" };

    async function checkTask(files: Record<string, string> = TASKS) {
      const user = userEvent.setup();
      const workspace = createMemoryWorkspace(files);
      render(<App adapter={{ platform: "web", workspace }} />);
      await openFolderFromWelcome(user, "tasks.md");
      await user.click(screen.getByText("tasks.md"));
      const checkbox = await screen.findByRole("checkbox", { name: "Mark task as done" });
      return { workspace, edit: () => fireEvent.click(checkbox) };
    }

    it("shows in the raw view, with the tab unsaved", async () => {
      const { edit } = await checkTask();
      edit();
      fireEvent.click(screen.getByRole("button", { name: "Raw" }));

      const raw = await screen.findByRole("textbox", { name: "Raw text content of tasks.md" });
      expect(rawEditorText(raw)).toContain("- [x] pack");
      expect(screen.getByRole("tab", { name: /tasks\.md.*unsaved/i })).toBeInTheDocument();
    });

    it("is saved by the Save shortcut", async () => {
      const { edit, workspace } = await checkTask();
      edit();
      fireEvent.keyDown(window, { key: "s", ctrlKey: true });

      await waitFor(() => expect(workspace.writeFile).toHaveBeenCalledTimes(1));
      expect(new TextDecoder().decode(workspace.writeFile.mock.lastCall?.[2])).toContain("- [x] pack");
    });

    it("is asked about when its tab is closed", async () => {
      const { edit } = await checkTask();
      edit();
      fireEvent.click(screen.getByRole("button", { name: "Close tasks.md" }));

      expect(await screen.findByRole("dialog", { name: "Save changes to tasks.md?" })).toBeInTheDocument();
    });

    it("stays in its own tab when another is shown", async () => {
      const { edit } = await checkTask();
      edit();
      fireEvent.click(screen.getByText("other.md"));

      await screen.findByText("Other note");
      expect(screen.getByRole("tab", { name: /tasks\.md.*unsaved/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "other.md" })).toBeInTheDocument();
    });

    it("is kept, and the tab marked, when the file changed on disk", async () => {
      const { edit, workspace } = await checkTask();
      workspace.changeExternally("tasks.md", "- [ ] pack\n- [ ] book");
      edit();
      fireEvent.focus(window);

      await screen.findByText(/changed on disk/i);
      expect(screen.getByRole("checkbox", { name: "Mark task as not done" })).toBeChecked();
    });

    it("follows the file when it is renamed", async () => {
      const { edit } = await checkTask();
      const explorer = screen.getByRole("navigation", { name: "File Explorer" });
      fireEvent.contextMenu(within(explorer).getByText("tasks.md"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
      const name = screen.getByRole("textbox", { name: "Entry name" });
      fireEvent.change(name, { target: { value: "trip.md" } });
      edit();
      fireEvent.keyDown(name, { key: "Enter" });

      expect(await screen.findByRole("tab", { name: /trip\.md.*unsaved/i })).toBeInTheDocument();
      expect(await screen.findByRole("checkbox", { name: "Mark task as not done" })).toBeChecked();
    });

    it("is asked about when the page is left", async () => {
      const { edit } = await checkTask();
      edit();
      const event = new Event("beforeunload", { cancelable: true });
      act(() => void window.dispatchEvent(event));

      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe("raw editor", () => {
    it("shows the cursor position in the status bar only while the raw editor is shown", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      const statusBar = screen.getByRole("contentinfo", { name: "Status Bar" });
      await screen.findByRole("heading", { name: "Hello Vista" });
      expect(statusBar).not.toHaveTextContent("Ln");

      await user.click(screen.getByRole("button", { name: "Raw" }));
      await appendToRawEditor(
        user,
        await screen.findByRole("textbox", { name: /Raw text content of readme\.md/i }),
        "!",
      );
      expect(statusBar).toHaveTextContent("Ln 2, Col 16");

      await user.click(screen.getByRole("button", { name: "Rich text" }));
      expect(statusBar).not.toHaveTextContent("Ln");
    });

    it("starts a reopened file with a fresh editor state after its tab was closed", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await makeReadmeDirty(user);
      await user.click(screen.getByRole("button", { name: "Close readme.md" }));
      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.click(within(dialog).getByRole("button", { name: "Don't Save" }));
      await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());

      await user.click(screen.getByText("readme.md"));
      await user.click(await screen.findByRole("button", { name: "Raw" }));

      expect(screen.getByRole("contentinfo", { name: "Status Bar" })).toHaveTextContent("Ln 1, Col 1");
    });

    it("describes the document's lines, size, line endings, and format in the status bar", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.click(screen.getByText("data.csv"));

      const statusBar = screen.getByRole("contentinfo", { name: "Status Bar" });
      for (const fact of ["3 lines", "24 B", "LF", "CSV"]) {
        expect(within(statusBar).getByText(fact)).toBeInTheDocument();
      }
    });

    it("applies a setting from the Editor section of Settings and remembers it", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openRawReadme(user);
      expect(document.querySelector(".cm-lineNumbers")).toBeInTheDocument();

      await user.keyboard("{Control>},{/Control}");
      const page = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(page).getByRole("button", { name: "Editor" }));
      await user.click(within(page).getByRole("switch", { name: "Line numbers" }));
      await user.keyboard("{Escape}");

      expect(document.querySelector(".cm-lineNumbers")).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "null")).toMatchObject({
        version: 1,
        editor: { lineNumbers: false },
      });
    });
  });

  describe("find", () => {
    it("finds and replaces text in the raw editor", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await openRawReadme(user);

      await user.keyboard("{Control>}f{/Control}");
      await user.keyboard("notes");
      const findBar = screen.getByLabelText("Find in file");
      expect(within(findBar).getByRole("status")).toHaveTextContent("1 of 1");

      await user.keyboard("{Control>}h{/Control}");
      await user.type(within(findBar).getByRole("textbox", { name: "Replace" }), "docs");
      await user.click(within(findBar).getByRole("button", { name: "Replace all" }));

      expect(rawEditorText(editor)).toBe("# Hello Vista\nThis is docs.");
      expect(within(findBar).getByRole("status")).toHaveTextContent("No results");
    });

    it("closes when the last tab closes, and stays closed for the next file", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openRawReadme(user);
      await user.keyboard("{Control>}f{/Control}");

      await user.click(screen.getByRole("button", { name: "Close readme.md" }));
      await user.click(screen.getByText("data.csv"));

      expect(screen.queryByLabelText("Find in file")).not.toBeInTheDocument();
    });

    it("closes with Escape and returns focus to the editor", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await openRawReadme(user);

      await user.keyboard("{Control>}f{/Control}");
      await user.keyboard("{Escape}");

      expect(screen.queryByLabelText("Find in file")).not.toBeInTheDocument();
      expect(editor).toHaveFocus();
    });

    it("finds and replaces text in the rendered Markdown view", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await screen.findByRole("heading", { name: "Hello Vista" });

      await user.keyboard("{Control>}h{/Control}");
      await user.keyboard("vista");
      const findBar = screen.getByLabelText("Find in file");
      expect(within(findBar).getByRole("status")).toHaveTextContent("1 of 1");
      await user.type(within(findBar).getByRole("textbox", { name: "Replace" }), "World");
      await user.click(within(findBar).getByRole("button", { name: "Replace (Enter)" }));

      expect(screen.getByRole("heading", { name: "Hello World" })).toBeInTheDocument();
      expect(within(findBar).getByRole("status")).toHaveTextContent("No results");
      await waitFor(() => expect(getTab("readme.md")).toHaveAccessibleName(/unsaved/i));
      await user.click(screen.getByRole("button", { name: "Raw" }));
      const raw = await screen.findByRole("textbox", { name: /Raw text content of readme\.md/i });
      // The rest is the editor's own Markdown, which may space the paragraph differently.
      expect(rawEditorText(raw)).toMatch(/^# Hello World\n+This is notes\.\n*$/);
    });

    it("finds text in CSV table cells", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));
      await user.click(screen.getByRole("button", { name: "Table" }));
      await screen.findByRole("gridcell", { name: "Alice" });

      await user.keyboard("{Control>}f{/Control}");
      await user.keyboard("bob");

      expect(screen.getByRole("gridcell", { name: "Bob" })).toHaveAttribute("data-find-match", "current");
      expect(screen.getByRole("gridcell", { name: "Alice" })).not.toHaveAttribute("data-find-match");
    });

    it("replaces text in CSV table cells, header included", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));
      await user.click(screen.getByRole("button", { name: "Table" }));
      await screen.findByRole("gridcell", { name: "Alice" });

      await user.keyboard("{Control>}h{/Control}");
      await user.keyboard("a");
      const findBar = screen.getByLabelText("Find in file");
      await user.type(within(findBar).getByRole("textbox", { name: "Replace" }), "4");
      await user.click(within(findBar).getByRole("button", { name: "Replace (Enter)" }));

      expect(screen.getByRole("columnheader", { name: "N4me" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Age" })).toHaveAttribute("data-find-match", "current");
      await user.click(within(findBar).getByRole("button", { name: "Replace all" }));

      expect(screen.getByRole("columnheader", { name: "4ge" })).toBeInTheDocument();
      expect(screen.getByRole("gridcell", { name: "4lice" })).toBeInTheDocument();
      expect(within(findBar).getByRole("status")).toHaveTextContent("No results");
    });
  });

  describe("go to", () => {
    it("opens a file at a line and column with Ctrl+P", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.keyboard("{Control>}p{/Control}");
      await user.keyboard("readme:2:3");
      expect(screen.getByRole("option", { name: "readme.mdMy Notes" })).toHaveAttribute("aria-selected", "true");
      await user.keyboard("{Enter}");

      const editor = await screen.findByRole("textbox", { name: "Raw text content of readme.md" });
      expect(getTab("readme.md")).toHaveAttribute("aria-selected", "true");
      await waitFor(() => expect(editor).toHaveFocus());
      expect(screen.getByRole("contentinfo", { name: "Status Bar" })).toHaveTextContent("Ln 2, Col 3");
    });

    it("moves to a line in the current file with Ctrl+G", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openRawReadme(user);

      await user.keyboard("{Control>}g{/Control}");
      expect(screen.getByRole("combobox", { name: "Go to file, or :line:column" })).toHaveValue(":");
      await user.keyboard("2{Enter}");

      expect(screen.queryByRole("dialog", { name: "Go to file" })).not.toBeInTheDocument();
      expect(screen.getByRole("contentinfo", { name: "Status Bar" })).toHaveTextContent("Ln 2, Col 1");
    });

    it("goes past the last line to the end of the file", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openRawReadme(user);

      await user.keyboard("{Control>}g{/Control}");
      await user.keyboard("99:99{Enter}");

      expect(screen.getByRole("contentinfo", { name: "Status Bar" })).toHaveTextContent("Ln 2, Col 15");
    });
  });

  describe("commands picker", () => {
    it("lists commands with Ctrl+Shift+P and runs the chosen one", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      expect(screen.getByRole("combobox", { name: "Run a command" })).toHaveValue(">");
      expect(screen.getByRole("option", { name: /^Workspace: Open Folder…/ })).toHaveAttribute("aria-selected", "true");
      await user.keyboard("about{Enter}");

      const settings = await screen.findByRole("region", { name: "Settings" });
      expect(within(settings).getByRole("button", { name: "About" })).toHaveAttribute("aria-current", "page");
      expect(screen.queryByRole("dialog", { name: "Commands" })).not.toBeInTheDocument();
    });

    it("lists the commands by category, in the order the spec gives", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      const categories = screen.getAllByRole("option").map((option) => option.textContent?.split(":")[0]);

      expect([...new Set(categories)]).toEqual([
        "Workspace",
        "File",
        "Tabs",
        "Edit",
        "Selection",
        "Table",
        "View",
        "Format",
        "Go",
        "Settings",
      ]);
    });

    it("opens Workspace Settings from the palette", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      await user.click(screen.getByRole("option", { name: "Workspace: Workspace Settings…" }));

      const page = await screen.findByRole("region", { name: "Settings" });
      expect(
        within(within(page).getByRole("navigation", { name: "Settings sections" })).getByRole("button", {
          name: "My Notes",
        }),
      ).toHaveAttribute("aria-current", "page");
      expect(within(page).getByRole("heading", { name: "My Notes" })).toBeInTheDocument();
    });

    it("shows a command that cannot run now as disabled and does not run it", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openRawReadme(user);

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      await user.keyboard("file save");
      const save = screen.getByRole("option", { name: /^File: Save\s*Ctrl \+ S$/ });
      expect(save).toHaveAttribute("aria-selected", "true");
      expect(save).toHaveAttribute("aria-disabled", "true");
      await user.keyboard("{Enter}");

      expect(screen.getByRole("dialog", { name: "Commands" })).toBeInTheDocument();
      expect(mockWorkspace.writeFile).not.toHaveBeenCalled();
    });

    it("runs an editing command in the editor the picker was opened from", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await makeReadmeDirty(user);

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      await user.keyboard("undo{Enter}");

      await waitFor(() => expect(rawEditorText(editor)).not.toBe(EDITED_README_CONTENT));
    });

    it("runs an editing command in the editor when opened by clicking the go-to-file field", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await makeReadmeDirty(user);

      await user.click(within(screen.getByRole("banner")).getByRole("button", { name: "Go to file" }));
      await user.keyboard(">undo{Enter}");

      await waitFor(() => expect(rawEditorText(editor)).not.toBe(EDITED_README_CONTENT));
    });

    it("switches the open picker between files, commands, and lines by shortcut", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openRawReadme(user);

      await user.keyboard("{Control>}p{/Control}");
      await user.keyboard("read");
      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      expect(screen.getByRole("combobox", { name: "Run a command" })).toHaveValue(">");

      await user.keyboard("{Control>}g{/Control}");
      expect(screen.getByRole("combobox", { name: "Go to file, or :line:column" })).toHaveValue(":");

      await user.keyboard("{Control>}p{/Control}");
      expect(screen.getByRole("combobox", { name: "Go to file, or :line:column" })).toHaveValue("");
    });

    it("says to open a folder when searching files with none open, and opens on files from the title bar's field once one is", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });
      // With no workspace the title bar has nothing to show, so it is not there.
      expect(screen.queryByRole("button", { name: "Go to file" })).not.toBeInTheDocument();

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}{Backspace}");
      expect(screen.getByRole("combobox", { name: "Go to file, or :line:column" })).toHaveValue("");
      expect(screen.getByText("Open a folder to find its files. Type > for commands.")).toBeInTheDocument();
      // jsdom does not turn Escape into the dialog's cancel event.
      fireEvent(screen.getByRole("dialog", { name: "Go to file" }), new Event("cancel", { cancelable: true }));

      await openFolderFromWelcome(user);
      await user.click(within(screen.getByRole("banner")).getByRole("button", { name: "Go to file" }));
      expect(screen.getByRole("combobox", { name: "Go to file, or :line:column" })).toHaveValue("");
    });
  });

  describe("start screen", () => {
    const WINDOWS_CHROME =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142.0.0.0 Safari/537.36";

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("offers the desktop app in the browser, on the start screen and then in the rail", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(WINDOWS_CHROME);
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      expect(await screen.findByRole("link", { name: "Download for Windows" })).toHaveAttribute(
        "href",
        "/download/windows",
      );
      expect(screen.getByRole("link", { name: "Download for Windows" })).toHaveAccessibleDescription(`v${APP_VERSION}`);
      // Without it, a host that answers with a page rather than the installer navigates away from the app.
      expect(screen.getByRole("link", { name: "Download for Windows" })).toHaveAttribute("download");

      await openFolderFromWelcome(user);
      const rail = screen.getByRole("navigation", { name: "Activity bar" });
      expect(within(rail).getByRole("link", { name: "Download Vista for Windows" })).toHaveAttribute(
        "href",
        "/download/windows",
      );
      expect(within(rail).getByRole("link", { name: "Download Vista for Windows" })).toHaveAttribute("download");
    });

    it.each([
      ["reports an ARM processor", () => Promise.resolve({ architecture: "arm", bitness: "64" }), null],
      [
        "reports an x86_64 processor",
        () => Promise.resolve({ architecture: "x86", bitness: "64" }),
        "Download for Linux",
      ],
      [
        "cannot name its processor",
        () => Promise.resolve({ architecture: "", bitness: "" }),
        "Download for Linux (x86_64)",
      ],
      [
        "is blocked from naming its processor",
        () => Promise.reject(new DOMException("Blocked", "NotAllowedError")),
        "Download for Linux (x86_64)",
      ],
    ])(
      "offers the matching download when Chromium on Linux, whose user agent says x86_64, %s",
      async (_case, answer, label) => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/142.0.0.0 Safari/537.36",
        );
        const getHighEntropyValues = vi.fn(answer);
        Object.defineProperty(navigator, "userAgentData", { value: { getHighEntropyValues }, configurable: true });
        try {
          render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
          await screen.findByRole("button", { name: "Open Folder…" });
          await waitFor(() => expect(getHighEntropyValues).toHaveBeenCalled());
          // Let the reported processor reach the screen before checking what it offers.
          await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

          const links = screen
            .queryAllByRole("link", { name: /Download for/ })
            .map((link) => link.getAttribute("aria-label") ?? link.textContent);
          expect(links).toEqual(label ? [label] : []);
        } finally {
          Reflect.deleteProperty(navigator, "userAgentData");
        }
      },
    );

    it("offers no download in the desktop app", async () => {
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(WINDOWS_CHROME);
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      expect(screen.queryByRole("link", { name: /Download for/ })).not.toBeInTheDocument();
    });

    it("shows key hints, not buttons, once a folder is open", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const main = screen.getByRole("main");

      expect(within(main).queryByRole("heading")).not.toBeInTheDocument();
      expect(within(main).getByText("Go to file")).toBeInTheDocument();
      expect(within(main).getByText("Ctrl + P")).toBeInTheDocument();
    });

    it("gives way to the document when a file is opened", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      await user.click(screen.getByText("readme.md"));

      await screen.findByRole("heading", { name: "Hello Vista" });
      expect(within(screen.getByRole("main")).queryByText("Ctrl + P")).not.toBeInTheDocument();
    });
  });

  describe("explorer", () => {
    it("expands the folders of a file opened from the picker", async () => {
      const user = userEvent.setup();
      const guide: WorkspaceNode = {
        id: "docs/guide.md",
        name: "guide.md",
        path: "docs/guide.md",
        kind: "file",
        extension: "md",
      };
      const mockWorkspace = createMockWorkspaceCapability({
        readTree: vi
          .fn()
          .mockResolvedValue([
            ...ROOT_TREE,
            { id: "docs", name: "docs", path: "docs", kind: "directory", children: [guide] },
          ]),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);
      const explorer = screen.getByRole("navigation", { name: "File Explorer" });
      expect(within(explorer).getByRole("button", { name: "docs" })).toHaveAttribute("aria-expanded", "false");

      await user.keyboard("{Control>}p{/Control}");
      await user.keyboard("guide{Enter}");

      await waitFor(() =>
        expect(within(explorer).getByRole("button", { name: "docs" })).toHaveAttribute("aria-expanded", "true"),
      );
      expect(within(explorer).getByRole("button", { name: "guide.md" })).toBeInTheDocument();
    });

    it("marks a file with unsaved changes", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const explorer = () => screen.getByRole("navigation", { name: "File Explorer" });

      await makeReadmeDirty(user);
      expect(within(explorer()).getByRole("button", { name: /^readme\.md\s*\(unsaved\)$/ })).toBeInTheDocument();

      await user.keyboard("{Control>}s{/Control}");
      await waitFor(() => expect(within(explorer()).getByRole("button", { name: "readme.md" })).toBeInTheDocument());
    });
  });

  describe("unsaved changes", () => {
    it("keeps a dirty tab open when closing it is cancelled", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await makeReadmeDirty(user);

      await user.click(screen.getByRole("button", { name: "Close readme.md" }));
      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(rawEditorText(screen.getByRole("textbox", { name: /Raw text content of readme\.md/i }))).toBe(
        EDITED_README_CONTENT,
      );
    });

    it("closes a dirty tab without saving when Don't Save is chosen", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);

      await user.click(screen.getByRole("button", { name: "Close readme.md" }));
      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.click(within(dialog).getByRole("button", { name: "Don't Save" }));

      await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());
      expect(mockWorkspace.writeFile).not.toHaveBeenCalled();
    });

    it("saves and then closes a dirty tab when Save is chosen", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);

      await user.click(screen.getByRole("button", { name: "Close readme.md" }));
      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.click(within(dialog).getByRole("button", { name: "Save" }));

      await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());
      expect(writtenTexts(mockWorkspace, "readme.md")).toEqual([EDITED_README_CONTENT]);
    });

    it("keeps a dirty tab open when saving fails during close", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability({
        writeFile: vi.fn().mockRejectedValue(new Error("Write access was denied.")),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);

      await user.click(screen.getByRole("button", { name: "Close readme.md" }));
      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.click(within(dialog).getByRole("button", { name: "Save" }));

      expect(
        await findToast(
          "Couldn't save readme.md. Something unexpected went wrong. Try again, and if it keeps happening, restart Vista.",
        ),
      ).toBeInTheDocument();
      expect(rawEditorText(screen.getByRole("textbox", { name: /Raw text content of readme\.md/i }))).toBe(
        EDITED_README_CONTENT,
      );
    });

    it("saves the active tab with Ctrl+S", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);

      await user.keyboard("{Control>}s{/Control}");

      expect(writtenTexts(mockWorkspace, "readme.md")).toEqual([EDITED_README_CONTENT]);
      await waitFor(() => expect(getTab("readme.md")).not.toHaveTextContent("(unsaved)"));
    });

    it("keeps a tab marked unsaved when it was edited while its save was in flight", async () => {
      const user = userEvent.setup();
      let finishWrite: () => void = () => {};
      const mockWorkspace = createMockWorkspaceCapability({
        writeFile: () =>
          new Promise<FileStat>((resolve) => {
            finishWrite = () => resolve({ size: 1, modifiedAt: 99_000 });
          }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      const editor = await makeReadmeDirty(user);

      await user.keyboard("{Control>}s{/Control}");
      await appendToRawEditor(user, editor, "!");
      await act(async () => finishWrite());

      expect(mockWorkspace.writeFile).toHaveBeenCalledTimes(1);
      expect(getTab("readme.md")).toHaveTextContent("(unsaved)");
    });

    it("asks again when the tab was edited while its save-then-close was in flight", async () => {
      const user = userEvent.setup();
      let finishWrite: () => void = () => {};
      const mockWorkspace = createMockWorkspaceCapability({
        writeFile: () =>
          new Promise<FileStat>((resolve) => {
            finishWrite = () => resolve({ size: 1, modifiedAt: 99_000 });
          }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      const editor = await makeReadmeDirty(user);

      await user.click(screen.getByRole("button", { name: "Close readme.md" }));
      await user.click(
        within(await screen.findByRole("dialog", { name: "Save changes to readme.md?" })).getByRole("button", {
          name: "Save",
        }),
      );
      await appendToRawEditor(user, editor, "!");
      await act(async () => finishWrite());

      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      expect(getTab("readme.md")).toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(rawEditorText(screen.getByRole("textbox", { name: /Raw text content of readme\.md/i }))).toBe(
        `${EDITED_README_CONTENT}!`,
      );
    });

    it("ignores Save and Close Tab shortcuts while a save prompt is open", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);

      await user.click(screen.getByRole("button", { name: "Close readme.md" }));
      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.keyboard("{Control>}s{/Control}{Alt>}w{/Alt}");
      await user.click(within(dialog).getByRole("button", { name: "Don't Save" }));

      await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(mockWorkspace.writeFile).not.toHaveBeenCalled();
    });

    it("warns that unsaved edits will be lost when deleting an open file", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await makeReadmeDirty(user);

      const explorer = screen.getByRole("navigation", { name: "File Explorer" });
      fireEvent.contextMenu(within(explorer).getByText("readme.md"));
      await user.click(screen.getByRole("menuitem", { name: "Delete" }));

      const dialog = await screen.findByRole("dialog", { name: 'Delete "readme.md"?' });
      expect(dialog).toHaveTextContent('Unsaved changes in "readme.md" will be lost.');
    });

    it("does not discard edits when the open file is selected again", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);

      await user.click(within(screen.getByRole("navigation", { name: "File Explorer" })).getByText("readme.md"));

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(rawEditorText(screen.getByRole("textbox", { name: /Raw text content of readme\.md/i }))).toBe(
        EDITED_README_CONTENT,
      );
    });

    it("warns before unload only while a tab has unsaved edits", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(await screen.findByRole("button", { name: "Raw" }));
      await screen.findByRole("textbox", { name: /Raw text content of readme\.md/i });

      const cleanEvent = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(cleanEvent);
      expect(cleanEvent.defaultPrevented).toBe(false);

      await appendToRawEditor(user, screen.getByRole("textbox", { name: /Raw text content of readme\.md/i }), "!");

      const dirtyEvent = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(dirtyEvent);
      expect(dirtyEvent.defaultPrevented).toBe(true);
    });
  });

  describe("startup folder restore", () => {
    const REMEMBERED_WORKSPACE = { id: "workspace-1", name: "My Notes", rootPath: "/notes" };

    it("reopens the last folder on startup without showing the picker", async () => {
      const mockWorkspace = createMockWorkspaceCapability({
        restoreFolder: vi.fn().mockResolvedValue({ status: "restored", folder: REMEMBERED_WORKSPACE }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      expect(await screen.findByText("readme.md")).toBeInTheDocument();
      expect(mockWorkspace.restoreFolder).toHaveBeenCalledWith(LEGACY_FOLDER_ID, { interactive: false });
      expect(mockWorkspace.pickFolder).not.toHaveBeenCalled();
    });

    it("reopens a remembered folder that needs permission when the user clicks its recent entry", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability({
        restoreFolder: vi
          .fn()
          .mockResolvedValueOnce({ status: "needs-permission", name: "My Notes" })
          .mockResolvedValueOnce({ status: "restored", folder: REMEMBERED_WORKSPACE }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      await user.click(await screen.findByRole("button", { name: "My Notes" }));

      expect(mockWorkspace.restoreFolder).toHaveBeenLastCalledWith(LEGACY_FOLDER_ID, { interactive: true });
      expect(await screen.findByText("readme.md")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Recent workspaces" })).not.toBeInTheDocument();
    });

    it("keeps the recent entry and shows no message when permission is dismissed again", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability({
        restoreFolder: vi.fn().mockResolvedValue({ status: "needs-permission", name: "My Notes" }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      await user.click(await screen.findByRole("button", { name: "My Notes" }));

      await waitFor(() =>
        expect(mockWorkspace.restoreFolder).toHaveBeenCalledWith(LEGACY_FOLDER_ID, { interactive: true }),
      );
      expect(screen.getByRole("button", { name: "My Notes" })).toHaveAccessibleDescription(/^Click to allow access/);
      expect(document.querySelector(".coden-toast")).not.toBeInTheDocument();
    });

    it("shows an info message and no reopen button when the last folder can no longer be opened", async () => {
      const mockWorkspace = createMockWorkspaceCapability({
        restoreFolder: vi.fn().mockResolvedValue({ status: "unavailable", name: "My Notes" }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      expect(
        await screen.findByText('Couldn\'t reopen "My Notes". It may have been moved or deleted.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Recent workspaces" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open Folder…" })).toBeInTheDocument();
    });

    it("reopens the last workspace's folder by its id", async () => {
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w1",
          workspaces: [{ id: "w1", name: "Notes", folderIds: ["folder-7"], lastOpenedAt: 1 }],
        }),
      );
      const mockWorkspace = createMockWorkspaceCapability({
        restoreFolder: vi.fn().mockResolvedValue({ status: "restored", folder: REMEMBERED_WORKSPACE }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      expect(await screen.findByText("readme.md")).toBeInTheDocument();
      expect(mockWorkspace.restoreFolder).toHaveBeenCalledTimes(1);
      expect(mockWorkspace.restoreFolder).toHaveBeenCalledWith("folder-7", { interactive: false });
    });

    it("remembers a picked folder as the workspace to reopen next time", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);

      await openFolderFromWelcome(user);

      const stored = JSON.parse(localStorage.getItem("vista.workspaces") ?? "null");
      expect(stored.workspaces).toMatchObject([{ name: "My Notes", folderIds: ["workspace-1"] }]);
      expect(stored.lastWorkspaceId).toBe(stored.workspaces[0].id);
    });

    it("offers Open Folder on the start screen when no folder is remembered", async () => {
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      expect(await screen.findByRole("button", { name: "Open Folder…" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Recent workspaces" })).not.toBeInTheDocument();
    });

    it("shows an error message when restoring the last folder fails unexpectedly", async () => {
      const mockWorkspace = createMockWorkspaceCapability({
        restoreFolder: vi.fn().mockRejectedValue(new Error("Storage is unavailable.")),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      expect(
        await findToast(
          "Couldn't reopen the last workspace. Something unexpected went wrong. Try again, and if it keeps happening, restart Vista.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open Folder…" })).toBeInTheDocument();
    });

    it("restores the last folder once under StrictMode", async () => {
      const mockWorkspace = createMockWorkspaceCapability({
        restoreFolder: vi.fn().mockResolvedValue({ status: "unavailable", name: "My Notes" }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />, { wrapper: StrictMode });

      expect(
        await screen.findByText('Couldn\'t reopen "My Notes". It may have been moved or deleted.'),
      ).toBeInTheDocument();
      expect(mockWorkspace.restoreFolder).toHaveBeenCalledTimes(1);
    });

    it("skips restore entirely when the host cannot access folders", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability({ isSupported: false });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));

      expect(mockWorkspace.restoreFolder).not.toHaveBeenCalled();
      expect(
        await findToast("Local folder access is not supported in this browser or environment."),
      ).toBeInTheDocument();
    });
  });

  describe("custom shortcuts", () => {
    function storeSettings(settings: Record<string, unknown>) {
      localStorage.setItem("vista.settings", JSON.stringify({ version: 1, ...settings }));
    }

    function storedShortcuts(): unknown {
      return JSON.parse(localStorage.getItem("vista.settings") ?? "{}").shortcuts;
    }

    async function openShortcuts(user: UserEvent): Promise<HTMLElement> {
      await runFromPalette(user, "Settings: Keyboard Shortcuts");
      return screen.findByRole("region", { name: "Settings" });
    }

    it("adds a key that runs the command beside its other keys, and saves it", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const page = await openShortcuts(user);

      await user.click(within(page).getByRole("button", { name: "Add Shortcut to Show All Commands" }));
      expect(within(page).getByRole("textbox", { name: "Press a shortcut for Show All Commands" })).toHaveFocus();
      await user.keyboard("{Control>}j{/Control}");

      const row = shortcutRow(page, "Show All Commands");
      expect(row).toHaveTextContent("Ctrl + Shift + P");
      expect(row).toHaveTextContent("Ctrl + J");
      expect(row).toHaveTextContent("Default: Ctrl + Shift + P");
      expect(storedShortcuts()).toEqual({ "palette.commands": ["Mod+Shift+P", "Mod+J"] });

      await user.keyboard("{Control>}j{/Control}");
      expect(screen.getByRole("combobox", { name: "Run a command" })).toBeInTheDocument();
    });

    it("cancels recording with Escape and keeps Settings open", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const page = await openShortcuts(user);

      await user.click(within(page).getByRole("button", { name: "Add Shortcut to Go to Line" }));
      await user.keyboard("{Escape}");

      expect(within(page).queryByRole("textbox", { name: /Press a shortcut/ })).not.toBeInTheDocument();
      expect(within(page).getByRole("button", { name: "Add Shortcut to Go to Line" })).toHaveFocus();
      expect(screen.getByRole("region", { name: "Settings" })).toBeInTheDocument();
      expect(storedShortcuts()).toBeUndefined();
    });

    it("refuses a key the command already has, and one that would stop typing", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const page = await openShortcuts(user);

      await user.click(within(page).getByRole("button", { name: "Add Shortcut to Go to Line" }));
      await user.keyboard("{Control>}g{/Control}");
      expect(within(page).getByRole("alert")).toHaveTextContent("Go to Line already has Ctrl + G.");
      await user.keyboard("{Control>}z{/Control}");
      expect(within(page).getByRole("alert")).toHaveTextContent("Ctrl + Z is Undo in the editor.");

      expect(within(page).getByRole("textbox", { name: "Press a shortcut for Go to Line" })).toHaveFocus();
      expect(storedShortcuts()).toBeUndefined();
    });

    it("asks before taking a key from another command, which keeps its other keys", async () => {
      const user = userEvent.setup();
      storeSettings({ shortcuts: { "goto.line": ["Mod+G", "Mod+L"] } });
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const page = await openShortcuts(user);

      await user.click(within(page).getByRole("button", { name: "Add Shortcut to Save All" }));
      await user.keyboard("{Control>}l{/Control}");
      expect(within(page).getByRole("alert")).toHaveTextContent("Ctrl + L is used by Go to Line.");
      expect(screen.queryByRole("combobox", { name: "Go to file, or :line:column" })).not.toBeInTheDocument();

      await user.click(within(page).getByRole("button", { name: "Replace" }));

      expect(shortcutRow(page, "Save All")).toHaveTextContent("Ctrl + L");
      expect(shortcutRow(page, "Go to Line")).toHaveTextContent("Ctrl + G");
      expect(shortcutRow(page, "Go to Line")).not.toHaveTextContent("Ctrl + L");
      expect(storedShortcuts()).toEqual({ "file.saveAll": ["Mod+L"] });
    });

    it("does not run the command whose key is pressed while recording", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const page = await openShortcuts(user);

      await user.click(within(page).getByRole("button", { name: "Add Shortcut to Save All" }));
      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");

      expect(within(page).getByRole("alert")).toHaveTextContent("Ctrl + Shift + P is used by Show All Commands.");
      expect(screen.queryByRole("combobox", { name: "Run a command" })).not.toBeInTheDocument();
    });

    it("removes a key, and resets a command after asking for a default key another command took", async () => {
      const user = userEvent.setup();
      storeSettings({ shortcuts: { "file.saveAll": ["Mod+P"] } });
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const page = await openShortcuts(user);
      expect(shortcutRow(page, "Go to File")).toHaveTextContent("None");

      await user.click(within(page).getByRole("button", { name: "Reset Go to File to Default" }));
      expect(within(page).getByRole("alert")).toHaveTextContent("Ctrl + P is used by Save All.");
      await user.click(within(page).getByRole("button", { name: "Replace" }));

      expect(shortcutRow(page, "Go to File")).toHaveTextContent("Ctrl + P");
      expect(shortcutRow(page, "Save All")).toHaveTextContent("None");
      // Save All has no key by default, so its empty list is not stored.
      expect(storedShortcuts()).toEqual({});

      await user.click(within(shortcutRow(page, "Go to File")).getByRole("button", { name: "Remove Ctrl + P" }));
      expect(storedShortcuts()).toEqual({ "goto.file": [] });
      await waitFor(() =>
        expect(within(page).getByRole("button", { name: "Add Shortcut to Go to File" })).toHaveFocus(),
      );
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
    });

    it.each([
      ["native", "Ctrl + N", "Ctrl + Tab", "Ctrl + Shift + PageDown"],
      ["web", "None", "Alt + PageDown", "None"],
    ] as const)(
      "gives the %s host the keys other apps use, where it can have them",
      async (platform, newFile, nextTab, moveRight) => {
        const user = userEvent.setup();
        render(<App adapter={{ platform, workspace: createMockWorkspaceCapability() }} />);
        const page = await openShortcuts(user);

        expect(shortcutRow(page, "Open Folder…")).toHaveTextContent("Ctrl + O");
        expect(shortcutRow(page, "New File")).toHaveTextContent(newFile);
        expect(shortcutRow(page, "Next Tab")).toHaveTextContent(nextTab);
        expect(shortcutRow(page, "Move Tab Right")).toHaveTextContent(moveRight);
        expect(shortcutRow(page, "Explorer")).toHaveTextContent("Ctrl + Shift + E");
      },
    );

    it("resets every shortcut after confirming", async () => {
      const user = userEvent.setup();
      storeSettings({ shortcuts: { "file.saveAll": ["Mod+P"], "goto.line": [] } });
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const page = await openShortcuts(user);

      const resetGroup = within(page).getByRole("group", { name: "Reset" });
      await user.click(within(resetGroup).getByRole("button", { name: "Reset all" }));
      await user.click(await screen.findByRole("button", { name: "Reset" }));

      expect(shortcutRow(page, "Go to File")).toHaveTextContent("Ctrl + P");
      expect(shortcutRow(page, "Go to Line")).toHaveTextContent("Ctrl + G");
      expect(storedShortcuts()).toEqual({});
      // With nothing left to reset, the button stays where it is, unavailable.
      expect(within(resetGroup).getByRole("button", { name: "Reset all" })).toBeDisabled();
    });

    it("says while recording that a key is saved once pressed, and stops on Cancel", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability() }} />);
      const page = await openShortcuts(user);

      const row = shortcutRow(page, "Go to Line");
      await user.click(within(row).getByRole("button", { name: "Add Shortcut to Go to Line" }));
      const field = within(row).getByRole("textbox", { name: "Press a shortcut for Go to Line" });
      expect(field).toHaveAccessibleDescription("Saved as soon as you press it. Esc cancels.");

      await user.click(within(row).getByRole("button", { name: "Cancel" }));
      expect(within(row).queryByRole("textbox")).not.toBeInTheDocument();
      expect(storedShortcuts()).toBeUndefined();
    });

    it("keeps recording while focus moves to Cancel, and stops once focus leaves the row", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability() }} />);
      const page = await openShortcuts(user);

      const row = shortcutRow(page, "Go to Line");
      await user.click(within(row).getByRole("button", { name: "Add Shortcut to Go to Line" }));
      const cancel = within(row).getByRole("button", { name: "Cancel" });
      act(() => cancel.focus());
      expect(within(row).getByRole("textbox", { name: "Press a shortcut for Go to Line" })).toBeInTheDocument();

      await user.tab();
      expect(within(row).queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("filters the list by command name or key", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const page = await openShortcuts(user);

      await user.type(within(page).getByRole("searchbox", { name: "Search commands or keys" }), "ctrl + g");

      expect(shortcutRow(page, "Go to Line")).toBeInTheDocument();
      expect(within(page).getAllByRole("listitem")).toHaveLength(1);
    });

    it("clears the search on Escape and closes Settings on the next one", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const page = await openShortcuts(user);
      const search = within(page).getByRole("searchbox", { name: "Search commands or keys" });

      await user.type(search, "save");
      await user.keyboard("{Escape}");

      expect(search).toHaveValue("");
      expect(screen.getByRole("region", { name: "Settings" })).toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
    });

    it("shows a command's first key in hints and the palette, and the next once it is removed", async () => {
      const user = userEvent.setup();
      storeSettings({ shortcuts: { "goto.file": ["Mod+Shift+O", "Mod+P"] } });
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      const main = screen.getByRole("main");
      expect(within(main).getByText("Ctrl + Shift + O")).toBeInTheDocument();

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      expect(screen.getByRole("option", { name: /^Go: Go to File/ })).toHaveTextContent("Ctrl + Shift + O");
      await user.keyboard("{Escape}");

      const page = await openShortcuts(user);
      await user.click(
        within(shortcutRow(page, "Go to File")).getByRole("button", { name: "Remove Ctrl + Shift + O" }),
      );
      expect(shortcutRow(page, "Go to File")).toHaveTextContent("Ctrl + P");

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");
      expect(screen.getByRole("option", { name: /^Go: Go to File/ })).toHaveTextContent("Ctrl + P");
    });

    it.each([false, true])("runs a command with any of its keys in the raw editor, with vim %s", async (vim) => {
      const user = userEvent.setup();
      storeSettings({ editor: { vim }, shortcuts: { "goto.line": ["Mod+G", "Mod+L"] } });
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await openRawReadme(user);

      await user.click(editor);
      await user.keyboard("{Control>}g{/Control}");
      expect(screen.getByRole("combobox", { name: "Go to file, or :line:column" })).toHaveValue(":");
      await user.keyboard("{Escape}");

      // Ctrl+L selects the line in CodeMirror; the command wins.
      await user.click(editor);
      await user.keyboard("{Control>}l{/Control}");
      expect(screen.getByRole("combobox", { name: "Go to file, or :line:column" })).toHaveValue(":");
    });
  });

  describe("commands", () => {
    it("has no menu bar", async () => {
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      expect(screen.queryByRole("menubar")).not.toBeInTheDocument();
    });

    it("saves every dirty file with Save All", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);
      await user.click(screen.getByText("data.csv"));
      await user.click(screen.getByRole("button", { name: "Raw" }));
      await appendToRawEditor(user, await screen.findByRole("textbox", { name: "Raw text content of data.csv" }), "!");

      await runFromPalette(user, "File: Save All");

      await waitFor(() => expect(mockWorkspace.writeFile).toHaveBeenCalledTimes(2));
      expect(writtenTexts(mockWorkspace, "readme.md")).toEqual([EDITED_README_CONTENT]);
      expect(writtenTexts(mockWorkspace, "data.csv")).toEqual([`${CSV_CONTENT}!`]);
    });

    it("starts naming a new file at the root with New File", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);

      await runFromPalette(user, "File: New File");
      await user.type(await screen.findByRole("textbox", { name: "Entry name" }), "todo.md{Enter}");

      expect(mockWorkspace.createFile).toHaveBeenCalledWith(expect.objectContaining({ id: "workspace-1" }), "todo.md");
    });

    it("closes Settings to show the explorer when New File runs from it", async () => {
      const viewport = stubViewport(true);
      try {
        const user = userEvent.setup();
        render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
        await openFolderFromWelcome(user);
        const rail = screen.getByRole("navigation", { name: "Activity bar" });
        await user.click(within(rail).getByRole("button", { name: "Settings" }));

        await runFromPalette(user, "File: New File");

        expect(screen.queryByRole("region", { name: "Settings" })).not.toBeInTheDocument();
        expect(explorerPanel()).not.toHaveAttribute("inert");
        expect(await screen.findByRole("textbox", { name: "Entry name" })).toBeVisible();
      } finally {
        viewport.restore();
      }
    });

    it("toggles word wrap from the palette and with Alt+Z", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openRawReadme(user);

      const storedWordWrap = () => JSON.parse(localStorage.getItem("vista.settings") ?? "null")?.editor?.wordWrap;
      await runFromPalette(user, "View: Word Wrap");
      expect(storedWordWrap()).toBe(false);
      await user.keyboard("{Alt>}z{/Alt}");

      expect(storedWordWrap()).toBe(true);
    });

    it("undoes in the raw editor with Undo, returning focus to it", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await makeReadmeDirty(user);

      await runFromPalette(user, "Edit: Undo");

      expect(rawEditorText(editor)).toBe(README_CONTENT);
      expect(editor).toHaveFocus();
    });

    it("lists every command, with its keys, in the Keyboard Shortcuts section", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);

      await screen.findByRole("button", { name: "Open Folder…" });
      await runFromPalette(user, "Settings: Keyboard Shortcuts");

      const dialog = await screen.findByRole("region", { name: "Settings" });
      expect(shortcutRow(dialog, "Save")).toHaveTextContent("Ctrl + S");
      expect(shortcutRow(dialog, "Word Wrap")).toHaveTextContent("Alt + Z");
      expect(shortcutRow(dialog, "Undo")).toHaveTextContent("Ctrl + Z");
      expect(shortcutRow(dialog, "Save All")).toHaveTextContent("None");
      const tabsSection = within(dialog).getByRole("list", { name: "Tabs" });
      expect(shortcutRow(tabsSection, "Close Tab")).toHaveTextContent("Alt + W");
    });

    it("closes the other tabs from a tab's menu", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(screen.getByText("data.csv"));

      fireEvent.contextMenu(getTab("readme.md"));
      await user.click(screen.getByRole("menuitem", { name: "Close Others" }));

      await waitFor(() => expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["readme.md"]));
    });

    it("moves focus to the remaining tab when a tab closes itself from its menu", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await user.click(screen.getByText("data.csv"));
      getTab("data.csv").focus();

      // The context menu key: a key press, then the contextmenu event.
      fireEvent.keyDown(getTab("data.csv"), { key: "ContextMenu" });
      fireEvent.contextMenu(getTab("data.csv"));
      await user.keyboard("{Enter}");

      await waitFor(() => expect(getTab("readme.md")).toHaveFocus());
    });

    it("does not move focus to the tabs later after a tab's close was cancelled", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await makeReadmeDirty(user);
      await user.click(screen.getByText("data.csv"));
      await user.click(getTab("readme.md"));
      getTab("readme.md").focus();
      // The context menu key: a key press, then the contextmenu event.
      fireEvent.keyDown(getTab("readme.md"), { key: "ContextMenu" });
      fireEvent.contextMenu(getTab("readme.md"));
      await user.keyboard("{Enter}");
      await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));

      // Closing the same tab another way, from the editor, leaves the tabs alone.
      await user.click(editor);
      await runFromPalette(user, "Tabs: Close Tab");
      await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Don't Save" }));

      await waitFor(() => expect(screen.queryByRole("tab", { name: /readme\.md/ })).not.toBeInTheDocument());
      expect(getTab("data.csv")).not.toHaveFocus();
    });

    it("shows the active file's folder and path in the path bar, and copies its relative path", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      expect(screen.queryByRole("contentinfo", { name: "Status Bar" })).not.toBeInTheDocument();

      await user.click(screen.getByText("data.csv"));

      expect(shownPath("My Notes / data.csv")).toBeInTheDocument();
      expect(screen.getByRole("tooltip", { name: "My Notes / data.csv" })).toBeInTheDocument();
      expect(within(statusBar()).queryByRole("button", { name: "Copy Path" })).not.toBeInTheDocument();
      expect(within(statusBar()).queryByRole("button", { name: /^Reveal/ })).not.toBeInTheDocument();
      await user.click(within(statusBar()).getByRole("button", { name: "Copy Relative Path" }));
      expect(writeText).toHaveBeenCalledWith("data.csv");
      expect(within(statusBar()).getByRole("status")).toHaveTextContent("Copied");
    });

    it("does not report a copy that failed", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));

      await user.click(within(statusBar()).getByRole("button", { name: "Copy Relative Path" }));
      expect(
        await screen.findByText(
          "Couldn't copy to the clipboard. Something unexpected went wrong. Try again, and if it keeps happening, restart Vista.",
        ),
      ).toBeInTheDocument();
      expect(within(statusBar()).getByRole("status")).toHaveTextContent("");
    });

    it("shows the active file's full path on desktop, copies it, and reveals the file", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      const reveal = vi.fn(async () => {});
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability({ reveal }) }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));

      expect(shownPath("/notes/data.csv")).toBeInTheDocument();
      await user.click(within(statusBar()).getByRole("button", { name: "Copy Path" }));
      expect(writeText).toHaveBeenCalledWith("/notes/data.csv");
      await user.click(within(statusBar()).getByRole("button", { name: "Reveal in File Explorer" }));
      expect(reveal).toHaveBeenCalledWith(expect.objectContaining({ rootPath: "/notes" }), "data.csv");
    });

    it("says so when the file manager can't show the file", async () => {
      const user = userEvent.setup();
      const reveal = vi.fn(async () => {
        throw new Error("No file manager.");
      });
      vi.spyOn(console, "error").mockImplementation(() => {});
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability({ reveal }) }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));

      await user.click(within(statusBar()).getByRole("button", { name: "Reveal in File Explorer" }));

      expect(
        await findToast(
          `Couldn't show "data.csv" in the file manager. Something unexpected went wrong. Try again, and if it keeps happening, restart Vista.`,
        ),
      ).toBeInTheDocument();
    });

    it("names the folder when the file manager can't show a root row", async () => {
      const user = userEvent.setup();
      const reveal = vi.fn(async () => {
        throw new Error("No file manager.");
      });
      vi.spyOn(console, "error").mockImplementation(() => {});
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability({ reveal }) }} />);
      await openFolderFromWelcome(user);

      fireEvent.contextMenu(within(explorerPanel()).getByRole("button", { name: "My Notes" }));
      await user.click(screen.getByRole("menuitem", { name: "Reveal in File Explorer" }));

      expect(
        await findToast(
          `Couldn't show "My Notes" in the file manager. Something unexpected went wrong. Try again, and if it keeps happening, restart Vista.`,
        ),
      ).toBeInTheDocument();
    });

    it("copies a tree entry's relative path, and offers its full path only on desktop", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      fireEvent.contextMenu(screen.getByText("readme.md"));
      expect(screen.queryByRole("menuitem", { name: "Copy Path" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("menuitem", { name: "Copy Relative Path" }));

      expect(writeText).toHaveBeenCalledWith("readme.md");
    });

    it("copies a tree entry's full path on desktop", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      fireEvent.contextMenu(screen.getByText("readme.md"));
      await user.click(screen.getByRole("menuitem", { name: "Copy Path" }));

      expect(writeText).toHaveBeenCalledWith("/notes/readme.md");
    });

    it("ends the tab menu with Copy Path, Copy Relative Path, and Reveal on desktop", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      const reveal = vi.fn(async () => {});
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability({ reveal }) }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));

      fireEvent.contextMenu(getTab("data.csv"));
      const menu = screen.getByRole("menu", { name: "Tab actions" });
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual([
        "Close",
        "Close Others",
        "Close to the Right",
        "Close Saved",
        "Close All",
        "Copy Path",
        "Copy Relative Path",
        "Reveal in File Explorer",
      ]);
      await user.click(within(menu).getByRole("menuitem", { name: "Copy Path" }));
      expect(writeText).toHaveBeenCalledWith("/notes/data.csv");

      fireEvent.contextMenu(getTab("data.csv"));
      await user.click(screen.getByRole("menuitem", { name: "Reveal in File Explorer" }));
      expect(reveal).toHaveBeenCalledWith(expect.objectContaining({ rootPath: "/notes" }), "data.csv");
    });

    it("offers only Copy Relative Path in the tab menu on the web", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));

      fireEvent.contextMenu(getTab("data.csv"));

      const menu = screen.getByRole("menu", { name: "Tab actions" });
      expect(within(menu).getAllByRole("menuitem").at(-1)).toHaveTextContent("Copy Relative Path");
      expect(within(menu).queryByRole("menuitem", { name: "Copy Path" })).not.toBeInTheDocument();
      expect(within(menu).queryByRole("menuitem", { name: /^Reveal/ })).not.toBeInTheDocument();
    });

    it("reveals a file, a folder, and a root row from the explorer on desktop", async () => {
      const user = userEvent.setup();
      const reveal = vi.fn<NonNullable<WorkspaceCapability["reveal"]>>(async () => {});
      const readTree = vi
        .fn()
        .mockResolvedValue([{ id: "docs", name: "docs", path: "docs", kind: "directory", children: [] }, ...ROOT_TREE]);
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability({ reveal, readTree }) }} />);
      await openFolderFromWelcome(user);
      const explorer = explorerPanel();

      fireEvent.contextMenu(within(explorer).getByText("readme.md"));
      await user.click(screen.getByRole("menuitem", { name: "Reveal in File Explorer" }));
      fireEvent.contextMenu(within(explorer).getByRole("button", { name: "docs" }));
      await user.click(screen.getByRole("menuitem", { name: "Reveal in File Explorer" }));
      fireEvent.contextMenu(within(explorer).getByRole("button", { name: "My Notes" }));
      expect(
        within(screen.getByRole("menu"))
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual(["New File", "New Folder", "Find in Folder", "Copy Path", "Reveal in File Explorer"]);
      await user.click(screen.getByRole("menuitem", { name: "Reveal in File Explorer" }));

      expect(reveal.mock.calls.map(([, path]) => path)).toEqual(["readme.md", "docs", ""]);
    });

    it("offers no Reveal in the explorer on the web", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);

      fireEvent.contextMenu(within(explorerPanel()).getByText("readme.md"));

      expect(screen.queryByRole("menuitem", { name: /^Reveal/ })).not.toBeInTheDocument();
    });

    it("copies and reveals the active file from the palette on desktop", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      const reveal = vi.fn(async () => {});
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability({ reveal }) }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));

      await runFromPalette(user, "File: Copy Path");
      expect(writeText).toHaveBeenLastCalledWith("/notes/data.csv");
      await runFromPalette(user, "File: Copy Relative Path");
      expect(writeText).toHaveBeenLastCalledWith("data.csv");
      await runFromPalette(user, "File: Reveal in File Explorer");
      expect(reveal).toHaveBeenCalledWith(expect.objectContaining({ rootPath: "/notes" }), "data.csv");
    });

    it("lists only Copy Relative Path of the three in the palette on the web", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("data.csv"));

      await user.keyboard("{Control>}{Shift>}p{/Shift}{/Control}");

      expect(screen.getByRole("option", { name: /^File: Copy Relative Path/ })).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: /^File: Copy Path/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("option", { name: /^File: Reveal/ })).not.toBeInTheDocument();
    });

    it("opens the app's editor menu on right click, and leaves Shift+right click to the browser", async () => {
      const user = userEvent.setup();
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await openRawReadme(user);

      expect(fireEvent.contextMenu(editor, { shiftKey: true })).toBe(true);
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();

      fireEvent.contextMenu(editor);
      const menu = screen.getByRole("menu", { name: "Editor actions" });
      expect(within(menu).getByRole("menuitem", { name: "Replace" })).toBeInTheDocument();
      expect(within(menu).getByRole("menuitem", { name: "Go to Line" })).toBeInTheDocument();
    });

    it("says how to paste when the clipboard cannot be read", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "readText").mockRejectedValue(new Error("denied"));
      vi.spyOn(console, "error").mockImplementation(() => {});
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await openRawReadme(user);

      fireEvent.contextMenu(editor);
      await user.click(screen.getByRole("menuitem", { name: "Paste" }));

      expect(await screen.findByText("Press Ctrl + V to paste.")).toBeInTheDocument();
      expect(rawEditorText(editor)).toBe(README_CONTENT);
    });

    it("pastes the clipboard's text into the raw editor", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "readText").mockResolvedValue("Pasted. ");
      render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
      const editor = await openRawReadme(user);

      fireEvent.contextMenu(editor);
      await user.click(screen.getByRole("menuitem", { name: "Paste" }));

      await waitFor(() => expect(rawEditorText(editor)).toBe(`Pasted. ${README_CONTENT}`));
    });
  });

  it("lists the path of every file with unsaved changes when closing several", async () => {
    const user = userEvent.setup();
    render(<App adapter={{ platform: "web", workspace: createMockWorkspaceCapability() }} />);
    await makeReadmeDirty(user);
    await user.click(screen.getByText("data.csv"));
    await user.click(screen.getByRole("button", { name: "Raw" }));
    await appendToRawEditor(user, await screen.findByRole("textbox", { name: "Raw text content of data.csv" }), "!");

    await runFromPalette(user, "Tabs: Close All Tabs");

    const dialog = await screen.findByRole("dialog", { name: "Save changes to 2 files?" });
    expect(
      within(dialog)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["readme.md", "data.csv"]);
  });

  it("drops a file read that finishes after another folder was opened", async () => {
    const user = userEvent.setup();
    let finishRead: (content: string) => void = () => {};
    const mockWorkspace = createMockWorkspaceCapability({
      pickFolder: vi
        .fn()
        .mockResolvedValueOnce({ id: "workspace-1", name: "My Notes", rootPath: "/notes" })
        .mockResolvedValueOnce({ id: "workspace-1", name: "My Notes", rootPath: "/notes" }),
      readFile: () =>
        new Promise((resolve) => {
          finishRead = (content) =>
            resolve({ bytes: new TextEncoder().encode(content), stat: { size: content.length, modifiedAt: 1 } });
        }),
    });
    render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
    await openFolderFromWelcome(user);

    await user.click(screen.getByText("readme.md"));
    await runFromPalette(user, "Workspace: Open Folder…");
    await waitFor(() => expect(mockWorkspace.readTree).toHaveBeenCalledTimes(2));
    await act(async () => finishRead(README_CONTENT));

    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });
  describe("settings for each workspace", () => {
    const MB = 1024 * 1024;

    // Stores the workspace createFoldersCapability made, over the notes folder, with settings of its own.
    function storeNotesWithSettings(settings: object) {
      localStorage.setItem(
        "vista.workspaces",
        JSON.stringify({
          version: 1,
          lastWorkspaceId: "w1",
          workspaces: [{ id: "w1", name: "Research", folderIds: ["notes"], lastOpenedAt: 1, settings }],
        }),
      );
    }

    const storedWorkspaceSettings = () =>
      JSON.parse(localStorage.getItem("vista.workspaces") ?? "null").workspaces[0].settings;

    it("opens a file over Vista's size limit within the workspace's own", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability([{ folder: NOTES_FOLDER, files: { "big.txt": PLAIN_TEXT } }], {
        stat: async () => ({ size: 20 * MB, modifiedAt: 1 }),
      });
      storeNotesWithSettings({ files: { maxOpenSizeMb: 30 } });
      render(<App adapter={{ platform: "web", workspace: capability }} />);

      await user.click((await findFileRows("big.txt"))[0]!);

      expect(await screen.findByRole("tab", { name: /big\.txt/ })).toBeInTheDocument();
    });

    it("changes the workspace's word wrap with Alt+Z when the workspace sets it, leaving Vista's", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability([{ folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } }]);
      storeNotesWithSettings({ editor: { wordWrap: false } });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await user.click((await findFileRows("a.txt"))[0]!);
      await screen.findByRole("textbox", { name: "Raw text content of a.txt" });

      await user.keyboard("{Alt>}z{/Alt}");

      await waitFor(() => expect(storedWorkspaceSettings()).toEqual({ editor: { wordWrap: true } }));
      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "null")?.editor?.wordWrap).toBeUndefined();
    });

    it("sets a setting for the workspace from its page, and gives it back to Vista's", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability([{ folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } }]);
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");
      await user.keyboard("{Control>},{/Control}");
      const group = within(await screen.findByRole("region", { name: "Settings" })).getByRole("group", {
        name: "Settings",
      });

      await user.click(within(group).getByRole("switch", { name: "Minimap" }));
      await waitFor(() => expect(storedWorkspaceSettings()).toEqual({ editor: { minimap: true } }));
      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "null")?.editor?.minimap).toBeUndefined();
      await user.click(within(group).getByRole("button", { name: "Use Vista's Setting for Minimap" }));

      await waitFor(() => expect(storedWorkspaceSettings()).toBeUndefined());
      expect(within(group).getByRole("switch", { name: "Minimap" })).not.toBeChecked();
    });

    it("changes Vista's minimap from the palette when the workspace sets only word wrap", async () => {
      const user = userEvent.setup();
      const { capability } = createFoldersCapability([{ folder: NOTES_FOLDER, files: { "a.txt": PLAIN_TEXT } }]);
      storeNotesWithSettings({ editor: { wordWrap: false } });
      render(<App adapter={{ platform: "web", workspace: capability }} />);
      await findFileRows("a.txt");

      await runFromPalette(user, "View: Minimap");

      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "null")?.editor?.minimap).toBe(true);
      expect(storedWorkspaceSettings()).toEqual({ editor: { wordWrap: false } });
    });
  });

  describe("files on disk", () => {
    const MB = 1024 * 1024;

    function fileNode(path: string): WorkspaceNode {
      return { id: path, name: path, path, kind: "file", extension: path.split(".").pop() ?? "" };
    }

    it("asks before overwriting a file another program changed, and overwrites when confirmed", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);
      mockWorkspace.changeExternally("readme.md", "Their version");

      await user.keyboard("{Control>}s{/Control}");
      const dialog = await screen.findByRole("dialog", { name: '"readme.md" changed on disk' });
      await user.click(within(dialog).getByRole("button", { name: "Overwrite" }));

      await waitFor(() => expect(mockWorkspace.textOf("readme.md")).toBe(EDITED_README_CONTENT));
      expect(getTab("readme.md")).not.toHaveTextContent("(unsaved)");
    });

    it("keeps the other program's version and the unsaved edits when overwriting is cancelled", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await makeReadmeDirty(user);
      mockWorkspace.changeExternally("readme.md", "Their version");

      await user.keyboard("{Control>}s{/Control}");
      const dialog = await screen.findByRole("dialog", { name: '"readme.md" changed on disk' });
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(mockWorkspace.textOf("readme.md")).toBe("Their version");
      expect(getTab("readme.md")).toHaveTextContent("(unsaved)");
    });

    it("reloads a clean tab whose file changed on disk when the window regains focus", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await waitFor(() => expect(screen.getByRole("heading", { name: "Hello Vista" })).toBeVisible());
      mockWorkspace.changeExternally("readme.md", "# Changed elsewhere");

      fireEvent.focus(window);

      expect(await screen.findByRole("heading", { name: "Changed elsewhere" })).toBeVisible();
      expect(getTab("readme.md")).not.toHaveTextContent("(unsaved)");
    });

    it("keeps unsaved edits and marks the tab when its file changed on disk", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      const editor = await makeReadmeDirty(user);
      mockWorkspace.changeExternally("readme.md", "Their version");

      fireEvent.focus(window);

      expect(
        await findToast('"readme.md" changed on disk. Saving it will ask before overwriting the other version.'),
      ).toBeInTheDocument();
      expect(within(statusBar()).getByText("Changed on disk")).toHaveAttribute(
        "title",
        "Another program changed this file. Saving asks before overwriting it.",
      );
      expect(rawEditorText(editor)).toBe(EDITED_README_CONTENT);
    });

    it("marks a tab whose file was deleted on disk", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);
      await user.click(screen.getByText("readme.md"));
      await screen.findByRole("heading", { name: "Hello Vista" });
      mockWorkspace.deleteExternally("readme.md");

      fireEvent.focus(window);

      expect(await within(statusBar()).findByText("Deleted on disk")).toBeInTheDocument();
      expect(getTab("readme.md")).toBeInTheDocument();
    });

    it("refuses a file over the size limit without reading it", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability({
        stat: async () => ({ size: 20 * MB, modifiedAt: 1 }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);

      await user.click(screen.getByText("readme.md"));

      expect(
        await findToast('"readme.md" is 20.0 MB, over the 10 MB limit. You can raise the limit in Settings.'),
      ).toBeInTheDocument();
      expect(mockWorkspace.readFile).not.toHaveBeenCalled();
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    });

    it("opens a larger file once the limit is raised in Settings", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability({
        stat: async () => ({ size: 20 * MB, modifiedAt: 1 }),
      });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await openFolderFromWelcome(user);

      await user.keyboard("{Control>},{/Control}");
      const dialog = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(dialog).getByRole("button", { name: "Files" }));
      const limit = within(dialog).getByRole("spinbutton", { name: "Largest file to open (MB)" });
      await user.clear(limit);
      await user.type(limit, "0");
      expect(within(dialog).getByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 512.");
      await user.clear(limit);
      await user.type(limit, "30");
      await user.click(within(dialog).getByRole("button", { name: "Close Settings" }));
      await user.click(screen.getByText("readme.md"));

      expect(await screen.findByRole("tab", { name: /readme\.md/ })).toBeInTheDocument();
    });

    it("lists a folder it couldn't read, and says so", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMemoryWorkspace(
        {},
        {
          tree: [
            { id: "private", name: "private", path: "private", kind: "directory", children: [], isUnreadable: true },
          ],
        },
      );
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);

      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));

      expect(await screen.findByRole("button", { name: "private" })).toHaveAccessibleDescription(
        "Vista can't read this folder, so its files aren't listed",
      );
    });

    it("refuses a binary file", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMemoryWorkspace({ "photo.bin": new Uint8Array([0x89, 0x00, 0x01]) });
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));

      await user.click(await screen.findByText("photo.bin"));

      expect(await findToast("Vista can't open \"photo.bin\" because it isn't a text file.")).toBeInTheDocument();
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    });

    it("opens a file that isn't UTF-8 read-only, so its characters are never rewritten", async () => {
      const user = userEvent.setup();
      // "café" in Windows-1252, which is not valid UTF-8.
      const mockWorkspace = createMemoryWorkspace(
        { "legacy.txt": new Uint8Array([0x63, 0x61, 0x66, 0xe9]) },
        { tree: [fileNode("legacy.txt")] },
      );
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));

      await user.click(await screen.findByText("legacy.txt"));
      const editor = await screen.findByRole("textbox", { name: /Raw text content of legacy\.txt/i });
      await appendToRawEditor(user, editor, "!");

      expect(
        await findToast('"legacy.txt" isn\'t UTF-8 text, so it opened read-only to keep its characters intact.'),
      ).toBeInTheDocument();
      expect(within(statusBar()).getByText("Read-only")).toBeInTheDocument();
      expect(rawEditorText(editor)).toBe("caf�");
      expect(getTab("legacy.txt")).not.toHaveTextContent("(unsaved)");
    });

    it("finds in a read-only file without offering replace", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMemoryWorkspace(
        { "legacy.txt": new Uint8Array([0x63, 0x61, 0x66, 0xe9]) },
        { tree: [fileNode("legacy.txt")] },
      );
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));
      await user.click(await screen.findByText("legacy.txt"));
      await screen.findByRole("textbox", { name: /Raw text content of legacy\.txt/i });

      await user.keyboard("{Control>}h{/Control}");
      await user.keyboard("caf");

      const findBar = screen.getByLabelText("Find in file");
      expect(within(findBar).getByRole("status")).toHaveTextContent("1 of 1");
      expect(within(findBar).queryByRole("textbox", { name: "Replace" })).not.toBeInTheDocument();
    });

    it("keeps a UTF-8 byte order mark when saving", async () => {
      const user = userEvent.setup();
      const bom = [0xef, 0xbb, 0xbf];
      const mockWorkspace = createMemoryWorkspace(
        { "notes.txt": new Uint8Array([...bom, ...new TextEncoder().encode("Hi")]) },
        { tree: [fileNode("notes.txt")] },
      );
      render(<App adapter={{ platform: "web", workspace: mockWorkspace }} />);
      await user.click(await screen.findByRole("button", { name: "Open Folder…" }));
      await user.click(await screen.findByText("notes.txt"));
      const editor = await screen.findByRole("textbox", { name: /Raw text content of notes\.txt/i });

      await appendToRawEditor(user, editor, "!");
      await user.keyboard("{Control>}s{/Control}");

      await waitFor(() => expect(mockWorkspace.writeFile).toHaveBeenCalledTimes(1));
      const [, , bytes] = mockWorkspace.writeFile.mock.calls[0] ?? [];
      expect([...(bytes ?? [])]).toEqual([...bom, ...new TextEncoder().encode("Hi!")]);
    });
  });

  describe("closing the desktop window", () => {
    function createWindow() {
      let check: () => Promise<boolean> = async () => true;
      const window = {
        onCloseRequested: vi.fn((next: () => Promise<boolean>) => {
          check = next;
          return () => {};
        }),
      };
      return { window, requestClose: () => check() };
    }

    it("draws the window's buttons on the start screen when the host has no system frame", async () => {
      const controls = {
        minimize: vi.fn(async () => {}),
        toggleMaximize: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
        startDragging: vi.fn(async () => {}),
        watchMaximized: vi.fn(() => () => {}),
      };
      const { window } = createWindow();
      render(
        <App
          adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), window: { ...window, controls } }}
        />,
      );
      await screen.findByRole("button", { name: "Open Folder…" });

      expect(screen.getByRole("button", { name: "Minimize" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Maximize" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    });

    it("draws no window buttons where the host draws the frame", async () => {
      const { window } = createWindow();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), window }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      expect(screen.queryByRole("button", { name: "Minimize" })).not.toBeInTheDocument();
    });

    it("closes at once when nothing is unsaved", async () => {
      const { window, requestClose } = createWindow();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), window }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await expect(requestClose()).resolves.toBe(true);
    });

    it("asks about unsaved edits, and stays open when the user cancels", async () => {
      const user = userEvent.setup();
      const { window, requestClose } = createWindow();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), window }} />);
      await makeReadmeDirty(user);

      let closing: Promise<boolean> = Promise.resolve(true);
      act(() => {
        closing = requestClose();
      });
      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

      await expect(closing).resolves.toBe(false);
      expect(getTab("readme.md")).toHaveTextContent("(unsaved)");
    });

    it("closes after the user saves", async () => {
      const user = userEvent.setup();
      const mockWorkspace = createMockWorkspaceCapability();
      const { window, requestClose } = createWindow();
      render(<App adapter={{ platform: "native", workspace: mockWorkspace, window }} />);
      await makeReadmeDirty(user);

      let closing: Promise<boolean> = Promise.resolve(false);
      act(() => {
        closing = requestClose();
      });
      const dialog = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.click(within(dialog).getByRole("button", { name: "Save" }));

      await expect(closing).resolves.toBe(true);
      expect(mockWorkspace.textOf("readme.md")).toBe(EDITED_README_CONTENT);
    });
  });

  describe("updating the desktop app", () => {
    beforeEach(() => {
      localStorage.setItem("vista.settings", JSON.stringify({ version: 1, updates: { checkAtStartup: true } }));
    });

    function createUpdater(options: { check?: () => Promise<unknown>; install?: () => Promise<void> } = {}) {
      const install = vi.fn(options.install ?? (async () => {}));
      const updater = {
        check: vi.fn(options.check ?? (async () => ({ version: "0.3.0", install }))),
      } as unknown as NonNullable<AppAdapter["updater"]>;
      return { updater, install };
    }

    /** Opens the install offer from the notice the startup check leaves. */
    async function openOffer(user: UserEvent) {
      await user.click(await screen.findByRole("button", { name: "Update to 0.3.0" }));
      return screen.findByRole("dialog", { name: "Vista 0.3.0 is available" });
    }

    it("shows a new version found at startup as a notice, not a prompt", async () => {
      const { updater, install } = createUpdater();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      expect(await screen.findByRole("button", { name: "Update to 0.3.0" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(install).not.toHaveBeenCalled();
    });

    it("says what the new version changes, from the release's notes, in the notice and the offer", async () => {
      const user = userEvent.setup();
      const install = vi.fn();
      const updater = {
        check: vi.fn(async () => ({ version: "0.3.0", notes: "Folders open faster.", install })),
      } as unknown as NonNullable<AppAdapter["updater"]>;
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      expect(await screen.findByRole("button", { name: "Update to 0.3.0" })).toHaveAttribute(
        "title",
        "Vista 0.3.0 is available. Folders open faster. Choose to install it.",
      );
      const offer = await openOffer(user);
      expect(within(offer).getByText(/^Folders open faster\. Install it now\?/)).toBeInTheDocument();
    });

    it("says what the new version changes in the interface language, and in English where it has no translation", async () => {
      const install = vi.fn();
      const updater = {
        check: vi.fn(async () => ({
          version: "0.3.0",
          notes: "Folders open faster.",
          notesByLocale: { "pt-BR": "Pastas abrem mais rápido." },
          install,
        })),
      } as unknown as NonNullable<AppAdapter["updater"]>;
      await act(() => i18n.setLocale("pt-BR"));
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      expect(await screen.findByRole("button", { name: "Atualizar para 0.3.0" })).toHaveAttribute(
        "title",
        expect.stringContaining("Pastas abrem mais rápido."),
      );
      await act(() => i18n.setLocale("es"));
      expect(screen.getByRole("button", { name: "Actualizar a 0.3.0" })).toHaveAttribute(
        "title",
        expect.stringContaining("Folders open faster."),
      );
    });

    it("keeps a dismissed version's notice away at the next start, but not a newer version's", async () => {
      const user = userEvent.setup();
      const { updater } = createUpdater();
      const { unmount } = render(
        <App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />,
      );

      await user.click(await screen.findByRole("button", { name: "Dismiss Vista 0.3.0" }));

      expect(screen.queryByRole("button", { name: "Update to 0.3.0" })).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem("vista.settings") ?? "null")).toMatchObject({
        updates: { checkAtStartup: true, dismissedVersion: "0.3.0" },
      });
      unmount();

      const again = createUpdater();
      const view = render(
        <App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater: again.updater }} />,
      );
      await waitFor(() => expect(again.updater.check).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("button", { name: "Update to 0.3.0" })).not.toBeInTheDocument();
      view.unmount();

      const newer = createUpdater({ check: async () => ({ version: "0.4.0", install: vi.fn() }) });
      render(
        <App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater: newer.updater }} />,
      );
      expect(await screen.findByRole("button", { name: "Update to 0.4.0" })).toBeInTheDocument();
    });

    it("shows a new version first under Updates in About, with its date, changes, and install", async () => {
      const user = userEvent.setup();
      const install = vi.fn();
      const openUrl = vi.fn(async () => {});
      const updater = {
        check: vi.fn(async () => ({ version: "0.3.0", date: "2026-11-30", notes: "Folders open faster.", install })),
      } as unknown as NonNullable<AppAdapter["updater"]>;
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater, openUrl }} />);
      // Dismissing the notice leaves the version in About, where the user goes to look for it.
      await user.click(await screen.findByRole("button", { name: "Dismiss Vista 0.3.0" }));

      await user.keyboard("{Control>},{/Control}");
      const settings = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(settings).getByRole("button", { name: "About" }));
      const updates = within(settings).getByRole("group", { name: "Updates" });
      const row = updates.firstElementChild as HTMLElement;
      expect(row).toHaveTextContent("Vista 0.3.0");
      expect(row).toHaveTextContent("November 30, 2026");
      expect(row).toHaveTextContent("Folders open faster.");

      await user.click(within(row).getByRole("button", { name: "Changelog for Vista 0.3.0" }));
      expect(openUrl).toHaveBeenCalledWith("https://vista.coden.dev/docs/changelog/0.3.0/");

      await user.click(within(row).getByRole("button", { name: "Install" }));
      expect(await screen.findByRole("dialog", { name: "Vista 0.3.0 is available" })).toBeInTheDocument();
    });

    it("offers a dismissed version when the user checks from About", async () => {
      const user = userEvent.setup();
      localStorage.setItem(
        "vista.settings",
        JSON.stringify({ version: 1, updates: { checkAtStartup: false, dismissedVersion: "0.3.0" } }),
      );
      const { updater } = createUpdater();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await user.keyboard("{Control>},{/Control}");
      const settings = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(settings).getByRole("button", { name: "About" }));
      await user.click(within(settings).getByRole("button", { name: "Check for Updates" }));

      expect(await screen.findByRole("dialog", { name: "Vista 0.3.0 is available" })).toBeInTheDocument();
    });

    it("says it is checking until the check answers", async () => {
      const user = userEvent.setup();
      let answer: (value: unknown) => void = () => {};
      const { updater } = createUpdater({ check: () => new Promise((resolve) => (answer = resolve)) });
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      await user.keyboard("{Control>},{/Control}");
      const settings = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(settings).getByRole("button", { name: "About" }));
      await user.click(within(settings).getByRole("button", { name: "Check for Updates" }));

      expect(within(settings).getByRole("button", { name: "Checking…" })).toBeDisabled();
      answer(null);
      expect(await within(settings).findByRole("button", { name: "Check for Updates" })).toBeEnabled();
    });

    it("offers a new version and installs it when accepted", async () => {
      const user = userEvent.setup();
      const { updater, install } = createUpdater();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      const dialog = await openOffer(user);
      await user.click(within(dialog).getByRole("button", { name: "Install and Restart" }));

      await waitFor(() => expect(install).toHaveBeenCalledTimes(1));
      expect(await findToast("Downloading Vista 0.3.0. Vista restarts when it's installed.")).toBeInTheDocument();
    });

    it("starts no second install while one is under way", async () => {
      const user = userEvent.setup();
      const { updater, install } = createUpdater({ install: () => new Promise<void>(() => {}) });
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      const offer = await openOffer(user);
      await user.click(within(offer).getByRole("button", { name: "Install and Restart" }));
      await waitFor(() => expect(install).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("button", { name: "Update to 0.3.0" })).not.toBeInTheDocument();

      await user.keyboard("{Control>},{/Control}");
      const settings = await screen.findByRole("region", { name: "Settings" });
      await user.click(within(settings).getByRole("button", { name: "About" }));
      await user.click(within(settings).getByRole("button", { name: "Check for Updates" }));

      expect(
        await findToast("Vista is already downloading an update. It restarts when it's installed."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(install).toHaveBeenCalledTimes(1);
    });

    it("installs nothing when the user declines", async () => {
      const user = userEvent.setup();
      const { updater, install } = createUpdater();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      const dialog = await openOffer(user);
      await user.click(within(dialog).getByRole("button", { name: "Later" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(install).not.toHaveBeenCalled();
    });

    it("asks about unsaved edits before restarting, and stays when the user cancels", async () => {
      const user = userEvent.setup();
      let release: () => void = () => {};
      const ready = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { updater, install } = createUpdater({
        check: async () => {
          await ready;
          return { version: "0.3.0", install };
        },
      });
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);
      await makeReadmeDirty(user);
      release();

      const offer = await openOffer(user);
      await user.click(within(offer).getByRole("button", { name: "Install and Restart" }));
      const unsaved = await screen.findByRole("dialog", { name: "Save changes to readme.md?" });
      await user.click(within(unsaved).getByRole("button", { name: "Cancel" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(install).not.toHaveBeenCalled();
      expect(getTab("readme.md")).toHaveTextContent("(unsaved)");
    });

    it("stays quiet when the check fails, such as offline", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { updater } = createUpdater({ check: async () => Promise.reject(new Error("offline")) });
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      await waitFor(() => expect(warn).toHaveBeenCalledWith("Could not check for updates:", expect.any(Error)));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText(/Couldn't check for updates/)).not.toBeInTheDocument();
      warn.mockRestore();
    });

    it("says so when the update fails to install", async () => {
      const user = userEvent.setup();
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const { updater } = createUpdater({ install: async () => Promise.reject(new Error("signature mismatch")) });
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      const dialog = await openOffer(user);
      await user.click(within(dialog).getByRole("button", { name: "Install and Restart" }));

      expect(
        await findToast(
          "Couldn't install Vista 0.3.0. The download or the installer failed. You can try again from About in Settings.",
        ),
      ).toBeInTheDocument();
      error.mockRestore();
    });

    it("asks once at startup under StrictMode, and still shows what it found", async () => {
      const { updater } = createUpdater();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />, {
        wrapper: StrictMode,
      });

      expect(await screen.findByRole("button", { name: "Update to 0.3.0" })).toBeInTheDocument();
      expect(updater.check).toHaveBeenCalledTimes(1);
    });

    it("asks nothing at startup unless the user turned it on", async () => {
      localStorage.removeItem("vista.settings");
      const { updater } = createUpdater();
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);
      await screen.findByRole("button", { name: "Open Folder…" });

      expect(updater.check).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("offers nothing when Vista is up to date", async () => {
      const { updater } = createUpdater({ check: async () => null });
      render(<App adapter={{ platform: "native", workspace: createMockWorkspaceCapability(), updater }} />);

      await waitFor(() => expect(updater.check).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Update to/ })).not.toBeInTheDocument();
    });
  });
});
