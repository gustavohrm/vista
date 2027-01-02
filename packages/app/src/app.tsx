import { addCursorAbove, addCursorBelow, selectLine } from "@codemirror/commands";
import { selectNextOccurrence, selectSelectionMatches } from "@codemirror/search";
import type { EditorView } from "@codemirror/view";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { version as APP_VERSION } from "../package.json";
import { changelogEntryFor } from "./changelog";
import {
  categoryLabel,
  resolveShortcuts,
  runCommand,
  sortByCategory,
  useCommandShortcuts,
  type Command,
} from "./commands";
import { findCodeMirrorView, runEditingAction, type EditingAction } from "./commands/editing";
import { runTableAction, TABLE_ACTIONS } from "./commands/table";
import type { TableStatus } from "./components/editor/csv-table-editor";
import type { TableSession } from "./components/editor/csv-table/table-session";
import { DocumentActions } from "./components/editor/document-actions";
import { EditorPane, type FindRequest } from "./components/editor/editor-pane";
import type { FindMode } from "./components/editor/find-bar";
import { FORMAT_ACTIONS, FORMAT_KEYS, FORMAT_LABELS } from "./components/editor/markdown-menus/actions";
import { findRichTextEditor, flushRichTextEditors } from "./components/editor/markdown-menus/registry";
import type { CursorInfo, EditorPosition, RawEditorStateCache } from "./components/editor/raw-editor";
import { ToastProvider, useToast } from "./components/feedback/toast";
import { UnsavedChangesDialog, type UnsavedChangesChoice } from "./components/feedback/unsaved-changes-dialog";
import { UpdateNotice } from "./components/feedback/update-notice";
import { ActivityRail, DrawerActivities } from "./components/layout/activity-rail";
import { ShellReveal } from "./components/layout/shell-reveal";
import { Sidebar, type ExplorerEntry, type ExplorerFolder, type NewEntryRequest } from "./components/layout/sidebar";
import { StartScreen, type StartHint } from "./components/layout/start-screen";
import { StatusBar } from "./components/layout/status-bar";
import { TabStrip } from "./components/layout/tab-strip";
import { TitleBar } from "./components/layout/title-bar";
import { useWindowDrag, WindowButtons } from "./components/layout/window-frame";
import { commandMenuEntries } from "./components/menu/command-menu";
import { MENU_SEPARATOR } from "./components/menu/menu";
import {
  COMMAND_QUERY_PREFIX,
  GoToDialog,
  type GoToFile,
  type GoToRequest,
  type PaletteCommand,
} from "./components/navigation/go-to-dialog";
import {
  DEFAULT_SEARCH_TOGGLES,
  SearchView,
  type ReplaceSkip,
  type SearchFocusRequest,
  type SearchToggles,
} from "./components/search/search-view";
import { LanguageSection } from "./components/settings/language-section";
import { SettingsPage, type SettingsSection } from "./components/settings/settings-page";
import { ShortcutsSection } from "./components/settings/shortcuts-section";
import { AboutSection, AppearanceSection, EditorSection, FilesSection } from "./components/settings/vista-sections";
import { WorkspacePage, type ManagedWorkspace, type WorkspaceLock } from "./components/settings/workspace-manager";
import { WorkspaceSwitcher, type FolderStatus, type RecentWorkspace } from "./components/workspace/workspace-switcher";
import { type CpuArchitecture, type DesktopDownload, desktopDownloadFor } from "./domain/desktop-download";
import { documentLocation } from "./domain/document-location";
import { imageMimeType, resolveImageSource } from "./domain/image-source";
import { resolveLinkTarget } from "./domain/link-target";
import { joinWorkspacePath } from "./domain/path-validation";
import { randomId } from "./domain/random-id";
import type { FieldMatch, FileResult } from "./domain/search/match";
import { createReplacer, isReplaceableMatch, type ReplaceSpec } from "./domain/search/replace";
import { DEFAULT_SEARCH_SORT, type SearchSort } from "./domain/search/sort-results";
import {
  BYTES_PER_MB,
  resolveSettings,
  splitEditorChanges,
  type EditorSettings,
  type WorkspaceSettings,
} from "./domain/settings";
import { decodeText, encodeText } from "./domain/text-codec";
import { getViewer, opensRaw } from "./domain/viewers";
import { isDesktopViewport, onDesktopViewportChange } from "./domain/viewport";
import { workspaceErrorKind } from "./domain/workspace-errors";
import {
  HOME_FOLDER_LOCATION,
  parseWorkspaceFile,
  serializeWorkspaceFile,
  WORKSPACE_FILE_DIRECTORY,
  WORKSPACE_FILE_PATH,
  type Session,
  type WorkspaceColor,
  type WorkspaceFileRead,
  type WorkspaceIcon,
  type WorkspaceRecord,
  type WorkspaceStorage,
} from "./domain/workspaces";
import { i18n, startLanguage, t, useIsLanguageReady, useLocale } from "./i18n";
import {
  LEGACY_FOLDER_ID,
  WorkspaceError,
  type AppAdapter,
  type AvailableUpdate,
  type FileStat,
  type RestoreFolderResult,
  type ViewMode,
  type WorkspaceFolder,
  type WorkspaceErrorKind,
  type WorkspaceNode,
} from "./ports";
import {
  documentKey,
  documentsReducer,
  findAffectedDocuments,
  getActiveDocument,
  INITIAL_DOCUMENTS_STATE,
  isSameStat,
  type DocumentsState,
  type FolderEntryRef,
  type OpenDocument,
  type RestoredTab,
} from "./state/documents";
import { loadFile } from "./state/load-file";
import { replaceInFiles } from "./state/replace-in-files";
import { savePastedImage } from "./state/save-pasted-image";
import { useSettings } from "./state/settings";
import { loadSettingsPage, saveSettingsPage } from "./state/settings-page";
import { createTableStore } from "./state/tables";
import { useWorkspaceSearch, type SearchableBuffer, type SearchableFolder } from "./state/use-workspace-search";
import { browserStorage, checkFolderOverlap, createWorkspaceStore, type WorkspaceDetails } from "./state/workspaces";
import { useApplyAppearance } from "./theme/appearance";
import { useTheme } from "./theme/theme-manager";

interface AppProps {
  /** Capabilities and platform information supplied by a Vista host. */
  adapter: AppAdapter;
}

/** A pending request to resolve unsaved changes, held until the user answers the dialog. */
interface UnsavedChangesRequest {
  /** Names of the documents the prompt is about. */
  fileNames: string[];
  /** Settles the waiting operation with the user's decision. */
  resolve: (choice: UnsavedChangesChoice) => void;
}

/** A folder of the open workspace: reachable with its tree, or a reason it isn't. */
interface OpenFolder {
  id: string;
  name: string;
  /** Null unless `status` is "ready". */
  folder: WorkspaceFolder | null;
  status: ExplorerFolder["status"];
  tree: WorkspaceNode[];
  /** Where the folder is from the home folder, set while the workspace's details live in its folder. */
  location?: string;
}

interface OpenWorkspace {
  id: string;
  name: string;
  icon: WorkspaceIcon;
  color: WorkspaceColor;
  storage: WorkspaceStorage;
  folders: OpenFolder[];
  /** The settings the workspace sets for itself; empty when it sets none. */
  settings: WorkspaceSettings;
}

/** A workspace that isn't open, as its page in Settings shows it, read without opening it. */
interface ManagedPage {
  /** Its folders carry no tree: the page lists them, and the explorer never shows them. */
  workspace: OpenWorkspace;
  lock: WorkspaceLock;
}

/** A workspace's file as read: its text as Vista would write it back, and every field it held. */
interface WorkspaceFileText {
  text: string;
  fields: Record<string, unknown>;
}

/** A stored workspace's folders, in order, and its details as its file gives them when it is kept there. */
type StoredRead =
  | {
      kind: "read";
      target: WorkspaceRecord;
      slots: FolderSlot[];
      /** The file as read, when the details came from it: its text as Vista writes it, and its fields. */
      readFile: WorkspaceFileText | null;
    }
  /** The home folder holds a file this Vista can't read, so nothing was read from it. */
  | { kind: "unreadable"; home: WorkspaceFolder }
  /** A newer action took over while it read, so it changed nothing. */
  | { kind: "stale" };

/**
 * The key hints on the empty frame of an open workspace, in the interface language, each with its
 * command's first key. A command the user left with no key has no hint.
 */
function startHints(commands: readonly Command[]): readonly StartHint[] {
  const hints = [
    { label: t("app.startHints.goToFile"), shortcut: commandShortcut(commands, "goto.file") },
    { label: t("app.startHints.allCommands"), shortcut: commandShortcut(commands, "palette.commands") },
  ];
  return hints.flatMap((hint) => (hint.shortcut ? [{ label: hint.label, shortcut: hint.shortcut }] : []));
}

/** The first key of a command, by id, or undefined when it has none. */
function commandShortcut(commands: readonly Command[], id: string): string | undefined {
  return commands.find((command) => command.id === id)?.shortcuts?.[0];
}

/** How many search results open in tabs at once without asking first, as `docs/specs/search.md`, "Results", sets. */
const MAX_TABS_UNASKED = 20;

const EDITOR_MENU = [
  "edit.cut",
  "edit.copy",
  "edit.paste",
  "selection.all",
  MENU_SEPARATOR,
  "find.find",
  "find.replace",
];
const RAW_EDITOR_MENU = [...EDITOR_MENU, "goto.line"];
/** The clipboard items the CSV table's right-click menu starts with. */
const TABLE_CLIPBOARD_MENU = ["edit.cut", "edit.copy", "edit.paste"];

/**
 * Renders the shared Vista application for a platform host.
 *
 * @param props - Shared application properties, including the host adapter.
 * @returns Shared application UI configured for the supplied platform.
 */
export function App({ adapter }: AppProps) {
  const isLanguageReady = useIsLanguageReady();
  // Read at the root, so a language change re-renders the whole interface and no text stays in the old one.
  useLocale();
  useEffect(() => {
    void (async () => {
      try {
        await startLanguage();
      } catch (error) {
        // Every dictionary is bundled, so only a build defect can fail this.
        console.error("Vista could not start the interface language.", error);
      }
    })();
  }, []);
  if (!isLanguageReady) {
    // Nothing until the language is in place, so the interface never shows English first and then switches.
    return null;
  }
  return (
    <ToastProvider>
      <AppShell adapter={adapter} />
    </ToastProvider>
  );
}

/**
 * Hosts the Vista application shell's state and behavior, nested under `ToastProvider`
 * so it can surface user-visible errors for workspace and document operations.
 *
 * @param props - Shared application properties, including the host adapter.
 * @returns Shared application UI configured for the supplied platform.
 */
function AppShell({ adapter }: AppProps) {
  // The commands and other memoized text are built again when the language changes.
  const locale = useLocale();
  const theme = useTheme();
  const toast = useToast();
  const [workspace, setWorkspace] = useState<OpenWorkspace | null>(null);
  // Whether a workspace has been open in this run, so the start screen knows it is not the first view.
  const [hasOpenedWorkspace, setHasOpenedWorkspace] = useState(false);
  if (workspace && !hasOpenedWorkspace) {
    setHasOpenedWorkspace(true);
  }
  // `documentKey`s of the expanded folders inside the workspace's folders.
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [documentsState, dispatchDocuments] = useReducer(documentsReducer, INITIAL_DOCUMENTS_STATE);
  // Starts true when restore will run, so the explorer never flashes its "Open Folder" state.
  const [isLoading, setIsLoading] = useState(adapter.workspace.isSupported);
  // Defaults to open at `md` and above (a persistent column there) and closed below it (a
  // transient overlay drawer), matching the breakpoint Sidebar itself switches behavior at.
  const [isSidebarOpen, setIsSidebarOpen] = useState(isDesktopViewport);
  const isSidebarOpenRef = useRef(isSidebarOpen);
  isSidebarOpenRef.current = isSidebarOpen;
  // Whether the explorer column was open when the window was last at `md` or wider. Narrowing
  // past `md` would turn an open column into a drawer over the document, so the explorer closes
  // then, and widening brings back the column as the user left it, whatever the drawer did since.
  const isColumnOpenRef = useRef(isSidebarOpen);
  const [isDesktop, setIsDesktop] = useState(isDesktopViewport);
  // Whether the status bar is wanted, while there is a document for it to describe. Not remembered.
  const [isStatusBarOpen, setIsStatusBarOpen] = useState(true);
  useEffect(
    () =>
      onDesktopViewportChange((isWide) => {
        setIsDesktop(isWide);
        if (isWide) {
          setIsSidebarOpen(isColumnOpenRef.current);
        } else {
          isColumnOpenRef.current = isSidebarOpenRef.current;
          setIsSidebarOpen(false);
        }
      }),
    [],
  );
  // The folders of each workspace other than the open one, as last seen, by workspace id.
  const [recentFolders, setRecentFolders] = useState<ReadonlyMap<string, RecentWorkspace["folders"]>>(() => new Map());
  const [workspaceStore] = useState(() => createWorkspaceStore(browserStorage, { now: Date.now, newId: randomId }));
  const [tableStore] = useState(() => createTableStore({ storage: browserStorage, now: Date.now }));
  // The shown table's rows under a filter and its selection's figures, for the status bar.
  const [tableStatus, setTableStatus] = useState<TableStatus | null>(null);
  // Folders picked through the browser's folder input, which the host can't remember, kept for the
  // run, so a workspace holding one, kept for the session only, opens again in it, as from its page.
  const sessionFoldersRef = useRef(new Map<string, WorkspaceFolder>());
  const pickFolder = useCallback(async () => {
    const picked = await adapter.workspace.pickFolder();
    if (picked?.accessMode === "fallback") {
      sessionFoldersRef.current.set(picked.id, picked);
    }
    return picked;
  }, [adapter.workspace]);
  const restoreFolder = useCallback(
    async (id: string, options: { interactive: boolean }): Promise<RestoreFolderResult> => {
      const known = sessionFoldersRef.current.get(id);
      // A copy for each opening, as the host gives, so a read the last opening left pending is told apart.
      return known ? { status: "restored", folder: { ...known } } : adapter.workspace.restoreFolder(id, options);
    },
    [adapter.workspace],
  );
  const [unsavedRequest, setUnsavedRequest] = useState<UnsavedChangesRequest | null>(null);
  // Tagged with its tab so a position from another tab is never shown.
  const [cursor, setCursor] = useState<{ key: string; position: CursorInfo } | null>(null);
  const [vimMode, setVimMode] = useState<{ key: string; mode: string | null } | null>(null);
  const [settings, updateSettings] = useSettings();
  useApplyAppearance(settings.appearance);
  const [find, setFind] = useState<FindRequest | null>(null);
  // The text the go-to picker opens with, or null while it is closed.
  const [goToQuery, setGoToQuery] = useState<string | null>(null);
  // A go-to target waiting for its tab's raw editor to show.
  const [pendingJump, setPendingJump] = useState<{ key: string; position: EditorPosition } | null>(null);
  // A heading a link asked to open a note at, shown once the note's rich view is ready.
  const [pendingHeading, setPendingHeading] = useState<{ key: string; fragment: string } | null>(null);
  // A File menu request to name a new entry at the workspace root.
  const [newEntryRequest, setNewEntryRequest] = useState<NewEntryRequest | null>(null);
  // The explorer's column shows the tree or the Search view; each keeps its state while the other shows.
  const [isSearchShown, setIsSearchShown] = useState(false);
  // The Search view's toggles and sort, kept while the app runs.
  const [searchToggles, setSearchToggles] = useState<SearchToggles>(DEFAULT_SEARCH_TOGGLES);
  const [searchSort, setSearchSort] = useState<SearchSort>(DEFAULT_SEARCH_SORT);
  // A request to put focus in the Search view's field, as Find in Files makes.
  const [searchFocus, setSearchFocus] = useState<SearchFocusRequest | null>(null);
  /** The Settings section shown in the frame, in place of the document; `null` while Settings is closed. */
  // Both start where Settings was before a reload of the window, so a reload doesn't close it.
  const [restoredSettingsPage] = useState(loadSettingsPage);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(restoredSettingsPage?.section ?? null);
  // The workspace whose page Settings shows while its section is "workspaces"; Appearance shows without one.
  const [managedId, setManagedId] = useState<string | null>(restoredSettingsPage?.workspaceId ?? null);
  // That workspace as read for its page, while it isn't the open one.
  const [managed, setManaged] = useState<ManagedPage | null>(null);
  // Re-renders after a change only the workspace store holds, such as removing a workspace from Recent.
  const [, rerenderStore] = useReducer((count: number) => count + 1, 0);
  // Raw editor state of each open tab: selection, scroll position, and undo history.
  const rawEditorStatesRef = useRef<RawEditorStateCache>(new Map());
  // The properties each open tab shows as their text, which last until the tab is closed.
  const propertiesShownAsTextRef = useRef(new Map<string, Set<string>>());
  // What each open tab keeps of its CSV table: selection, undo history, filters, and scroll position.
  const tableSessionsRef = useRef(new Map<string, TableSession>());
  // Holds the startup restore so StrictMode's second effect run reuses it instead of restoring
  // twice. Restoring twice would matter because a second attempt can see the folder as forgotten.
  const startupRestoreRef = useRef<Promise<void> | null>(null);
  // Async flows such as save-then-close read the buffers as they are when each step runs, not as
  // they were when the flow started.
  const documentsRef = useRef(documentsState);
  documentsRef.current = documentsState;
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  // The settings in force: Vista's, with each one the open workspace sets for itself in its place.
  // Vista's sections in Settings still show and change Vista's own.
  const workspaceSettings = workspace?.settings;
  const settingsInForce = useMemo(() => resolveSettings(settings, workspaceSettings), [settings, workspaceSettings]);
  const managedRef = useRef(managed);
  managedRef.current = managed;
  /** The open workspace, or the one whose page Settings shows, by id; the open one when none is given. */
  const targetWorkspace = useCallback((workspaceId?: string): OpenWorkspace | null => {
    const open = workspaceRef.current;
    if (workspaceId === undefined || open?.id === workspaceId) {
      return open;
    }
    const page = managedRef.current;
    return page?.workspace.id === workspaceId && page.lock === null ? page.workspace : null;
  }, []);
  /** Changes a workspace wherever it shows: as the open one, or on its page in Settings. */
  const updateWorkspace = useCallback((workspaceId: string, change: (previous: OpenWorkspace) => OpenWorkspace) => {
    setWorkspace((previous) => (previous?.id === workspaceId ? change(previous) : previous));
    // A workspace that isn't open shows its folders in the navigation as last seen, so its page's
    // changes go there too.
    const page = managedRef.current;
    if (page?.workspace.id === workspaceId && workspaceRef.current?.id !== workspaceId) {
      const { folders } = change(page.workspace);
      setRecentFolders((known) =>
        new Map(known).set(workspaceId, summarizeFolders(folders.filter((entry) => !isMissingFolder(entry)))),
      );
    }
    setManaged((previous) =>
      previous?.workspace.id === workspaceId ? { ...previous, workspace: change(previous.workspace) } : previous,
    );
  }, []);
  // Set while the open workspace's session is being restored, so it isn't saved over before then.
  const sessionRestoreRef = useRef<object | null>(null);
  // The session last written, with its workspace, so an unchanged session isn't written again.
  const savedSessionRef = useRef<string | null>(null);

  // A folder that is open now, by id; null when it isn't reachable or isn't part of the workspace.
  const readyFolder = useCallback(
    (folderId: string): WorkspaceFolder | null =>
      workspaceRef.current?.folders.find((candidate) => candidate.id === folderId)?.folder ?? null,
    [],
  );
  // Whether a folder an async step started with is still open; hosts may reuse ids, so compare identity.
  const isStillOpen = useCallback(
    (folder: WorkspaceFolder) =>
      workspaceRef.current?.folders.some((candidate) => candidate.folder === folder) ?? false,
    [],
  );
  // The workspace's search index, which follows the reachable folders and the unsaved edits.
  const searchableFolders = useMemo<SearchableFolder[]>(
    () => (workspace?.folders ?? []).flatMap(({ folder, name }) => (folder ? [{ folder, name }] : [])),
    [workspace],
  );
  const searchableBuffers = useMemo<SearchableBuffer[]>(
    () =>
      documentsState.documents.map(({ key, folderId, path, content, isDirty }) => ({
        key,
        folderId,
        path,
        content,
        isDirty,
      })),
    [documentsState.documents],
  );
  const workspaceSearch = useWorkspaceSearch({
    workspace: adapter.workspace,
    folders: searchableFolders,
    buffers: searchableBuffers,
    maxBytes: settingsInForce.files.maxOpenSizeMb * BYTES_PER_MB,
  });
  const { fileChanged: searchFileChanged, moved: searchMoved, removed: searchRemoved } = workspaceSearch;

  const setFolderTree = useCallback((folder: WorkspaceFolder, tree: WorkspaceNode[]) => {
    setWorkspace((previous) =>
      previous
        ? {
            ...previous,
            folders: previous.folders.map((entry) => (entry.folder === folder ? { ...entry, tree } : entry)),
          }
        : previous,
    );
  }, []);

  const activeDocument = getActiveDocument(documentsState);
  // Closing the last tab closes the find bar, so opening a file later does not bring it back unasked.
  if (activeDocument === null && find !== null) {
    setFind(null);
  }

  useEffect(() => {
    const openKeys = new Set(documentsState.documents.map((doc) => doc.key));
    for (const key of rawEditorStatesRef.current.keys()) {
      if (!openKeys.has(key)) {
        rawEditorStatesRef.current.delete(key);
      }
    }
    for (const key of propertiesShownAsTextRef.current.keys()) {
      if (!openKeys.has(key)) {
        propertiesShownAsTextRef.current.delete(key);
      }
    }
    for (const key of tableSessionsRef.current.keys()) {
      if (!openKeys.has(key)) {
        tableSessionsRef.current.delete(key);
      }
    }
  }, [documentsState.documents]);
  const activeDocumentKey = activeDocument?.key ?? null;
  // The active tab once its file is read; a restored tab has no content to show before.
  const shownDocument = activeDocument?.isPending ? null : activeDocument;
  const locateDocument = useCallback(
    (doc: { folderId: string; path: string }) => {
      const entry = workspace?.folders.find((candidate) => candidate.id === doc.folderId);
      return entry?.folder
        ? documentLocation(
            { rootPath: entry.folder.rootPath, name: entry.name },
            doc.path,
            adapter.platform === "native",
          )
        : null;
    },
    [adapter.platform, workspace],
  );
  const activeLocation = useMemo(
    () => (shownDocument ? locateDocument(shownDocument) : null),
    [locateDocument, shownDocument],
  );
  const hasDirtyDocuments = documentsState.documents.some((doc) => doc.isDirty);
  const isPromptingForUnsavedChanges = unsavedRequest !== null;
  const isPromptingRef = useRef(isPromptingForUnsavedChanges);
  isPromptingRef.current = isPromptingForUnsavedChanges;

  // The rich text view reports an edit once the typing pauses. Anything that reads or replaces a tab's
  // text calls this first, so the edit is in `documentsRef` and not lost.
  const reportPendingEdits = useCallback(() => flushSync(flushRichTextEditors), []);

  const saveDocument = useCallback(
    async (key: string): Promise<boolean> => {
      reportPendingEdits();
      const doc = documentsRef.current.documents.find((candidate) => candidate.key === key);
      const target = doc ? readyFolder(doc.folderId) : null;
      if (!doc || !target) {
        return false;
      }
      const bytes = encodeText(doc.content, doc.hasBom);
      try {
        let stat: FileStat;
        try {
          stat = await adapter.workspace.writeFile(target, doc.path, bytes, { expected: doc.diskStat });
        } catch (err) {
          if (!(err instanceof WorkspaceError && err.kind === "conflict")) {
            throw err;
          }
          const overwrite = await toast.confirm({
            title: t("app.files.changedOnDisk.title", { name: doc.name }),
            message: t("app.files.changedOnDisk.message"),
            confirmLabel: t("common.overwrite"),
            destructive: true,
          });
          if (!overwrite) {
            return false;
          }
          stat = await adapter.workspace.writeFile(target, doc.path, bytes);
        }
        dispatchDocuments({ type: "saved", key, content: doc.content, stat });
        searchFileChanged(target, doc.path);
        return true;
      } catch (err) {
        console.error("Failed to save file:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.save", { name: doc.name }), err) });
        return false;
      }
    },
    [adapter.workspace, readyFolder, reportPendingEdits, searchFileChanged, toast],
  );

  /**
   * Asks the user what to do with unsaved edits before documents close or the workspace changes.
   * Saving stays manual, so the only automatic write is the one the user chose. The prompt repeats
   * for edits made after the user answered, such as typing while a save is in flight, so the
   * caller never closes a buffer the user has not seen.
   *
   * @param keys - Documents about to be closed; clean ones are not mentioned.
   * @param alreadyApproved - Buffer contents the user already saved or chose to discard.
   * @returns The approved buffer contents, to pass back when closing later, or `null` if the user
   *   cancelled or a save failed.
   */
  const confirmUnsavedChanges = useCallback(
    async function confirm(
      keys: readonly string[],
      alreadyApproved: ApprovedEdits = NO_APPROVED_EDITS,
    ): Promise<ApprovedEdits | null> {
      reportPendingEdits();
      const pendingDocuments = documentsRef.current.documents.filter(
        (doc) => doc.isDirty && keys.includes(doc.key) && alreadyApproved.get(doc.key) !== doc.content,
      );
      if (pendingDocuments.length === 0) {
        return alreadyApproved;
      }
      const choice = await new Promise<UnsavedChangesChoice>((resolve) => {
        setUnsavedRequest({
          fileNames: describeUnsavedDocuments(pendingDocuments, workspaceRef.current?.folders ?? []),
          resolve,
        });
      });
      if (choice === "cancel") {
        return null;
      }
      if (choice === "save") {
        const results = await Promise.all(pendingDocuments.map((doc) => saveDocument(doc.key)));
        if (!results.every(Boolean)) {
          return null;
        }
      }
      const approved = new Map(alreadyApproved);
      for (const doc of pendingDocuments) {
        approved.set(doc.key, doc.content);
      }
      // Edits made while the prompt or the save was pending need their own answer.
      return confirm(keys, approved);
    },
    [reportPendingEdits, saveDocument],
  );

  const confirmUnsavedChangesInAllDocuments = useCallback(
    (alreadyApproved?: ApprovedEdits) =>
      confirmUnsavedChanges(
        documentsRef.current.documents.map((doc) => doc.key),
        alreadyApproved,
      ),
    [confirmUnsavedChanges],
  );

  const closeDocuments = useCallback(
    async (keys: readonly string[]) => {
      if (!(await confirmUnsavedChanges(keys))) {
        return false;
      }
      dispatchDocuments({ type: "close", keys: [...keys] });
      return true;
    },
    [confirmUnsavedChanges],
  );

  const handleUnsavedChoice = useCallback(
    (choice: UnsavedChangesChoice) => {
      if (!unsavedRequest) {
        return;
      }
      setUnsavedRequest(null);
      unsavedRequest.resolve(choice);
    },
    [unsavedRequest],
  );

  // Prevented only while some document has unsaved edits, so leaving asks only when there is something to lose.
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      reportPendingEdits();
      if (documentsRef.current.documents.some((doc) => doc.isDirty)) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [reportPendingEdits]);

  // A desktop window closes without `beforeunload`, so the host asks before it closes instead.
  useEffect(
    () =>
      adapter.window?.onCloseRequested(async () => {
        // A second prompt over a pending one would leave the first flow waiting forever.
        if (isPromptingRef.current) {
          return false;
        }
        return (await confirmUnsavedChangesInAllDocuments()) !== null;
      }),
    [adapter.window, confirmUnsavedChangesInAllDocuments],
  );

  const confirmUnsavedChangesRef = useRef(confirmUnsavedChangesInAllDocuments);
  confirmUnsavedChangesRef.current = confirmUnsavedChangesInAllDocuments;

  /** A newer version the startup check found, shown as a quiet notice until installed or dismissed. */
  const [noticedUpdate, setNoticedUpdate] = useState<AvailableUpdate | null>(null);

  /**
   * The newer version the last check found, at startup or from About, which About shows first under
   * Updates. Unlike the notice, dismissing doesn't hide it: About is where the user goes to look.
   */
  const [foundUpdate, setFoundUpdate] = useState<AvailableUpdate | null>(null);

  // Set while an update downloads and installs, so the notice and About can't start a second one.
  const isInstallingRef = useRef(false);

  /**
   * Asks to install `update` and installs it once accepted, after asking about unsaved changes, since
   * installing restarts Vista. While an install is under way it only says so.
   */
  const offerUpdate = useCallback(
    async (update: AvailableUpdate, isCancelled: () => boolean = () => false) => {
      if (isInstallingRef.current) {
        toast.show({ kind: "info", text: t("app.update.alreadyDownloading") });
        return;
      }
      const notes = notesFor(update);
      const accepted = await toast.confirm({
        title: t("app.update.offer.title", { version: update.version }),
        message: notes ? t("app.update.offer.messageWithNotes", { notes }) : t("app.update.offer.message"),
        confirmLabel: t("app.update.offer.install"),
        cancelLabel: t("app.update.offer.later"),
      });
      // A prompt already open belongs to another flow; replacing it would leave that flow waiting forever.
      if (!accepted || isCancelled() || isPromptingRef.current || (await confirmUnsavedChangesRef.current()) === null) {
        return;
      }
      // Checked again: another offer may have been accepted while this one waited on the user.
      if (isInstallingRef.current) {
        return;
      }
      isInstallingRef.current = true;
      setNoticedUpdate(null);
      toast.show({ kind: "info", text: t("app.update.downloading", { version: update.version }) });
      try {
        await update.install();
      } catch (err) {
        isInstallingRef.current = false;
        console.error("Failed to install the update:", err);
        toast.show({
          kind: "error",
          text: t("failures.installUpdate", { version: update.version }),
        });
      }
    },
    [toast],
  );

  // Read once, like the switch below: dismissing a notice applies to the next start.
  const dismissedVersionRef = useRef(settings.updates.dismissedVersion);

  /**
   * Asks the updater for a newer version. At startup, which happens only when the user turned on
   * **Check at startup**, the check is quiet: being offline is not something to interrupt the user
   * about, and a newer version shows as a notice rather than a prompt, unless the user dismissed
   * that version's notice before. Asked for from About, it says what it found and offers the
   * install. `pending` is a check already under way, to handle its result instead of asking again.
   */
  const checkForUpdates = useCallback(
    async ({
      isRequested,
      isCancelled = () => false,
      pending,
    }: {
      isRequested: boolean;
      isCancelled?: () => boolean;
      pending?: Promise<AvailableUpdate | null>;
    }) => {
      const updater = adapter.updater;
      if (!updater) {
        return;
      }
      let update;
      try {
        update = await (pending ?? updater.check());
      } catch (err) {
        if (isCancelled()) {
          return;
        }
        console.warn("Could not check for updates:", err);
        if (isRequested) {
          toast.show({ kind: "error", text: t("failures.checkUpdates") });
        }
        return;
      }
      if (isCancelled()) {
        return;
      }
      setFoundUpdate(update);
      if (!update) {
        if (isRequested) {
          toast.show({ kind: "info", text: t("app.update.upToDate") });
        }
        return;
      }
      if (!isRequested) {
        if (update.version !== dismissedVersionRef.current) {
          setNoticedUpdate(update);
        }
        return;
      }
      await offerUpdate(update, isCancelled);
    },
    [adapter.updater, offerUpdate, toast],
  );

  const dismissUpdateNotice = useCallback(
    (version: string) => {
      setNoticedUpdate(null);
      updateSettings({ updates: { dismissedVersion: version } });
    },
    [updateSettings],
  );

  const updateNotice = noticedUpdate && (
    <UpdateNotice
      version={noticedUpdate.version}
      notes={notesFor(noticedUpdate)}
      onInstall={() => void offerUpdate(noticedUpdate)}
      onDismiss={() => dismissUpdateNotice(noticedUpdate.version)}
    />
  );

  // The browser offers the desktop app; the desktop app offers nothing.
  const [desktopDownload, setDesktopDownload] = useState<DesktopDownload | null>(null);
  useEffect(() => {
    if (adapter.platform !== "web") {
      return;
    }
    let isCancelled = false;
    void (async () => {
      const cpu = await readCpuArchitecture();
      if (!isCancelled) {
        const download = desktopDownloadFor(navigator.userAgent, cpu);
        // The web app is deployed with each release, so its own version is the one the link downloads.
        setDesktopDownload(download && { ...download, version: APP_VERSION });
      }
    })();
    return () => {
      isCancelled = true;
    };
  }, [adapter.platform]);

  // Read once, so turning the switch on asks at the next start, not now; About checks on request.
  const checkAtStartupRef = useRef(settings.updates.checkAtStartup);
  // Holds the startup request so StrictMode's second effect run handles its result instead of
  // asking the release host again. Clearing the flag instead would drop the offer: the first run is
  // the one StrictMode cancels.
  const startupCheckRef = useRef<Promise<AvailableUpdate | null> | null>(null);

  // Checked once per launch, and only when the user asked for it.
  useEffect(() => {
    if (!checkAtStartupRef.current || !adapter.updater) {
      return;
    }
    startupCheckRef.current ??= adapter.updater.check();
    let isCancelled = false;
    void checkForUpdates({ isRequested: false, isCancelled: () => isCancelled, pending: startupCheckRef.current });
    return () => {
      isCancelled = true;
    };
  }, [adapter.updater, checkForUpdates]);

  /**
   * Reopens a session's tabs as tabs that read their file when first shown. Each file is checked
   * first, and the tabs whose file no longer exists are dropped with one notice.
   *
   * @param restore - The token of this restore in `sessionRestoreRef`.
   */
  const restoreSessionTabs = useCallback(
    async (opened: OpenWorkspace, session: Session, restore: object) => {
      const checked = await Promise.all(
        session.tabs.map(async (tab): Promise<{ tab: RestoredTab; isGone: boolean } | null> => {
          const folder = opened.folders.find((entry) => entry.id === tab.folderId)?.folder;
          // A folder Vista can't reach says why on its row; its tabs aren't reopened.
          if (!folder) {
            return null;
          }
          try {
            return { tab, isGone: (await adapter.workspace.stat(folder, tab.path)) === null };
          } catch (err) {
            // Kept: reading it when it is shown reports the problem.
            console.warn("Failed to check a file from the last session:", err);
            return { tab, isGone: false };
          }
        }),
      );
      // Another workspace opened during the checks.
      if (sessionRestoreRef.current !== restore) {
        return;
      }
      sessionRestoreRef.current = null;
      const activeTab = session.tabs[session.activeIndex];
      const kept = checked.flatMap((entry) => (entry && !entry.isGone ? [entry.tab] : []));
      const gone = checked.flatMap((entry) => (entry?.isGone ? [entry.tab] : []));
      dispatchDocuments({
        type: "restore",
        tabs: kept,
        activeIndex: findRestoredActiveIndex(session.tabs, kept, activeTab),
      });
      if (gone.length > 0) {
        toast.show({ kind: "info", text: describeGoneSessionFiles(gone) });
      }
    },
    [adapter.workspace, toast],
  );

  /**
   * Makes a workspace the open one, closing the previous one's tabs after asking about their unsaved
   * edits. The folders' trees are read before, so a failed read leaves the previous state intact.
   *
   * @param open - Called once the user has answered about unsaved edits; marks the workspace opened
   *   in the store and returns it with its folders, or null when it is gone meanwhile.
   * @param approvedEdits - Unsaved edits the user already agreed to lose or saved before the
   *   folders were read. Edits made meanwhile are asked about again.
   * @returns Whether the workspace opened; false when the user kept their unsaved edits instead.
   */
  const adoptWorkspace = useCallback(
    async (open: () => OpenWorkspace | null, approvedEdits?: ApprovedEdits): Promise<boolean> => {
      if (!(await confirmUnsavedChangesInAllDocuments(approvedEdits))) {
        return false;
      }
      const opened = open();
      if (!opened) {
        return false;
      }
      const previous = workspaceRef.current;
      if (previous) {
        setRecentFolders((known) => new Map(known).set(previous.id, summarizeFolders(previous.folders)));
      }
      const session = workspaceStore.loadSession(opened.id);
      const restore = {};
      sessionRestoreRef.current = restore;
      setWorkspace(opened);
      // Its page now shows it as the open workspace.
      setManaged((page) => (page?.workspace.id === opened.id ? null : page));
      setExpandedKeys(toExpandedKeys(opened, session));
      dispatchDocuments({ type: "close", keys: documentsRef.current.documents.map((doc) => doc.key) });
      void restoreSessionTabs(opened, session, restore);
      if (opened.folders.some((entry) => entry.folder?.accessMode === "fallback")) {
        toast.show({
          kind: "info",
          text: t("app.workspace.fallbackSaving"),
        });
      }
      return true;
    },
    [confirmUnsavedChangesInAllDocuments, restoreSessionTabs, toast, workspaceStore],
  );

  /** A folder as its root row shows it, reading its tree when the host restored it. */
  const toOpenFolder = useCallback(
    async (id: string, result: RestoreFolderResult): Promise<OpenFolder> => {
      switch (result.status) {
        case "restored":
          try {
            const tree = await adapter.workspace.readTree(result.folder);
            return { id, name: result.folder.name, folder: result.folder, status: "ready", tree };
          } catch (err) {
            console.error("Failed to read a folder:", err);
            toast.show({
              kind: "error",
              text: failureText(t("failures.operations.readFolder", { name: result.folder.name }), err),
            });
            return { id, name: result.folder.name, folder: null, status: "unavailable", tree: [] };
          }
        case "needs-permission":
        case "unavailable":
          return { id, name: result.name, folder: null, status: result.status, tree: [] };
        case "none":
          // The host lost what it remembered, so it has no name to show either.
          return { id, name: unknownFolderName(), folder: null, status: "unavailable", tree: [] };
      }
    },
    [adapter.workspace, toast],
  );

  // The file text last read, written, or being written for each workspace, so a change rewrites it once.
  const writtenFileRef = useRef(new Map<string, string>());
  // The fields of each workspace's file as last read, which writing it keeps, so a later version's additions survive.
  const fileFieldsRef = useRef(new Map<string, Record<string, unknown>>());
  /** Notes a workspace's file as read, or that there is none to keep. */
  const rememberReadFile = useCallback((workspaceId: string, file: WorkspaceFileText | null) => {
    if (file === null) {
      writtenFileRef.current.delete(workspaceId);
      fileFieldsRef.current.delete(workspaceId);
    } else {
      writtenFileRef.current.set(workspaceId, file.text);
      fileFieldsRef.current.set(workspaceId, file.fields);
    }
  }, []);
  const fileWriteRef = useRef<Promise<void>>(Promise.resolve());
  /** Runs a change to a workspace file after every one queued before it, so the writes land in order. */
  const queueFileWrite = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const previous = fileWriteRef.current;
    const run = (async () => {
      await previous;
      return task();
    })();
    fileWriteRef.current = (async () => {
      try {
        await run;
      } catch {
        // The caller reports its own failure; the writes queued after it still run.
      }
    })();
    return run;
  }, []);
  // The newest open the user asked for, so an older one still reading its folders doesn't replace it.
  const openRequestRef = useRef<object | null>(null);
  /** Starts an open, superseding any still under way; the result says whether it is still the newest. */
  const beginOpen = useCallback(() => {
    const request = {};
    openRequestRef.current = request;
    return () => openRequestRef.current === request;
  }, []);
  // Workspaces being deleted, which nothing opens meanwhile.
  const deletingIdsRef = useRef(new Set<string>());
  const readWorkspaceFile = useCallback(
    async (home: WorkspaceFolder): Promise<WorkspaceFileRead | { status: "missing" }> => {
      const stat = await adapter.workspace.stat(home, WORKSPACE_FILE_PATH);
      if (!stat) {
        return { status: "missing" };
      }
      // A workspace file is a few hundred bytes; one past the open limit is not one Vista wrote.
      if (stat.size > settings.files.maxOpenSizeMb * BYTES_PER_MB) {
        return { status: "unreadable" };
      }
      const decoded = decodeText((await adapter.workspace.readFile(home, WORKSPACE_FILE_PATH)).bytes);
      return "text" in decoded ? parseWorkspaceFile(decoded.text, home.name) : { status: "unreadable" };
    },
    [adapter.workspace, settings.files.maxOpenSizeMb],
  );

  /**
   * Reads a stored workspace's folders, and its details from its file when it is kept in its folder,
   * applying the file to the store as it is now. A file that is gone keeps the workspace on the device.
   *
   * @param record - The stored workspace.
   * @param restore - Restores one of its folders by id.
   * @param isCurrent - Whether the action that asked for the read is still current; once it isn't,
   *   the read stops before it changes the store.
   */
  const readStoredWorkspace = useCallback(
    async (
      record: WorkspaceRecord,
      restore: (id: string) => Promise<RestoreFolderResult>,
      isCurrent: () => boolean,
    ): Promise<StoredRead> => {
      const homeId = record.folderIds[0]!;
      const homeResult = await restore(homeId);
      let target = record;
      let slots: FolderSlot[] | null = null;
      let readFile: WorkspaceFileText | null = null;
      // A takeover queued meanwhile may have given the file to another workspace, which leaves this one on the device.
      const ownsFile = () => {
        const latest = workspaceStore.workspace(record.id);
        return latest?.storage === "folder" && latest.folderIds[0] === homeId;
      };
      const onDevice = () => workspaceStore.workspace(record.id) ?? record;
      if (record.storage === "folder" && homeResult.status === "restored") {
        const home = homeResult.folder;
        // A change to its page still being written would otherwise be read back as it was, and undone.
        await fileWriteRef.current;
        const read = await readWorkspaceFile(home);
        if (!isCurrent()) {
          return { kind: "stale" };
        }
        if (!ownsFile()) {
          target = onDevice();
        } else if (read.status === "unreadable") {
          return { kind: "unreadable", home };
        } else if (read.status === "missing") {
          target = workspaceStore.storeOnDevice(record.id) ?? record;
          toast.show({
            kind: "info",
            text: t("app.workspace.storage.fileGone", { path: `${home.name}/${WORKSPACE_FILE_PATH}` }),
          });
        } else {
          slots = [{ kind: "folder", id: homeId, result: homeResult }];
          const located: Record<string, string> = {};
          for (const location of read.details.folders.slice(1)) {
            // Asked one at a time, so each permission prompt follows the one before it.
            const knownId = Object.hasOwn(record.locations, location) ? record.locations[location] : undefined;
            // oxlint-disable-next-line eslint/no-await-in-loop -- a workspace has few folders
            const found = await findLocatedFolder(home, location, knownId, {
              restore,
              resolveRelative: adapter.workspace.resolveRelative?.bind(adapter.workspace),
            });
            if (found) {
              located[location] = found.id;
              slots.push({ kind: "folder", id: found.id, result: found.result, location });
            } else {
              slots.push({ kind: "missing", location });
            }
          }
          // The workspace may have changed while its folders were found, and the file as read would undo that.
          if (!isCurrent()) {
            return { kind: "stale" };
          }
          if (ownsFile()) {
            const applied = workspaceStore.applyWorkspaceFile(record.id, read.details, located);
            target = applied?.workspace ?? record;
            readFile = { text: serializeWorkspaceFile(read.details, read.fields), fields: read.fields };
            // The file no longer lists these folders and no workspace holds them, so their host may forget them.
            await Promise.all(
              (applied?.unusedFolderIds ?? []).map(async (folderId) => {
                try {
                  await adapter.workspace.forgetFolder(folderId);
                } catch (err) {
                  // Nothing uses the folder any more; the host keeping a record of it is harmless.
                  console.warn("Failed to forget a folder the workspace file dropped:", err);
                }
              }),
            );
          } else {
            target = onDevice();
            slots = null;
          }
        }
      }
      if (!slots) {
        slots = [{ kind: "folder", id: homeId, result: homeResult }];
        for (const id of target.folderIds.slice(1)) {
          // oxlint-disable-next-line eslint/no-await-in-loop -- a workspace has few folders
          slots.push({ kind: "folder", id, result: await restore(id) });
        }
      }
      return { kind: "read", target, slots, readFile };
    },
    [adapter.workspace, readWorkspaceFile, toast, workspaceStore],
  );

  /**
   * Opens a folder as the one-folder workspace on the device that is exactly it.
   *
   * @param isCurrent - Whether the open is still wanted once the folder is read; nothing opens when
   *   a newer action took over meanwhile.
   */
  const openPlainFolder = useCallback(
    async (folder: WorkspaceFolder, isCurrent: () => boolean, approvedEdits?: ApprovedEdits) => {
      const tree = await adapter.workspace.readTree(folder);
      const entry: OpenFolder = { id: folder.id, name: folder.name, folder, status: "ready", tree };
      return adoptWorkspace(
        () => (isCurrent() ? withLocations(workspaceStore.openFolder(folder), [entry]) : null),
        approvedEdits,
      );
    },
    [adapter.workspace, adoptWorkspace, workspaceStore],
  );

  /**
   * Opens a stored workspace by restoring each of its folders. At startup (`interactive` false) it
   * opens only when no folder needs permission, so the start screen can offer to ask for it; asked
   * by the user, it opens with whichever folders are reachable, and the others say why on their rows.
   * A workspace stored in its folder takes its details and folders from its file, as it is now.
   *
   * @param record - The stored workspace.
   * @param options.restored - Folders already restored, by id, so they are not restored twice.
   * @param options.isNewestOpen - Whether the open that led here is still the newest, for an open
   *   that started before this one; this starts its own when none is given.
   * @returns Whether the workspace opened.
   */
  const openStoredWorkspace = useCallback(
    async (
      record: WorkspaceRecord,
      {
        interactive,
        approvedEdits,
        restored,
        isNewestOpen = beginOpen(),
      }: {
        interactive: boolean;
        approvedEdits?: ApprovedEdits;
        restored?: ReadonlyMap<string, RestoreFolderResult>;
        isNewestOpen?: () => boolean;
      },
    ): Promise<boolean> => {
      // A workspace deleted meanwhile, or one being deleted, has nothing left to open.
      const isCurrent = () =>
        isNewestOpen() && !deletingIdsRef.current.has(record.id) && workspaceStore.workspace(record.id) !== null;
      const restore = async (id: string) => restored?.get(id) ?? (await restoreFolder(id, { interactive }));
      const read = await readStoredWorkspace(record, restore, isCurrent);
      if (read.kind === "stale") {
        return false;
      }
      if (read.kind === "unreadable") {
        toast.show({ kind: "info", text: describeUnreadableFile(read.home.name) });
        return openPlainFolder(read.home, isCurrent, approvedEdits);
      }
      const { target, slots, readFile } = read;
      const results = slots.flatMap((slot): [string, RestoreFolderResult][] =>
        slot.kind === "folder" ? [[slot.id, slot.result]] : [],
      );
      setRecentFolders((known) => new Map(known).set(record.id, summarizeRestored(results)));
      const isWaiting = results.some(([, result]) => result.status === "needs-permission");
      if (!results.some(([, result]) => result.status === "restored") || (!interactive && isWaiting)) {
        const gone = results.flatMap(([, result]) => (result.status === "unavailable" ? [result.name] : []));
        // A folder the host has nothing for is gone too, though it has no name to give. At startup that
        // stays quiet, since nothing was asked for; opened by choice, nothing else would say why it didn't.
        const isLost = interactive && results.some(([, result]) => result.status === "none");
        if (!isWaiting && (gone.length > 0 || isLost)) {
          toast.show({ kind: "info", text: describeUnreachableWorkspace(target, gone) });
        }
        return false;
      }
      const folders = await Promise.all(
        slots.map(async (slot) => {
          if (slot.kind === "missing") {
            return missingFolder(slot.location);
          }
          const entry = await toOpenFolder(slot.id, slot.result);
          return slot.location === undefined ? entry : { ...entry, location: slot.location };
        }),
      );
      const opened = withLocations(target, folders);
      const wasAdopted = await adoptWorkspace(() => {
        if (!isCurrent()) {
          return null;
        }
        workspaceStore.markOpened(target.id);
        // The file as read, so it is only written again once something changes.
        rememberReadFile(target.id, readFile);
        return opened;
      }, approvedEdits);
      return wasAdopted;
    },
    [
      adoptWorkspace,
      beginOpen,
      openPlainFolder,
      readStoredWorkspace,
      rememberReadFile,
      restoreFolder,
      toOpenFolder,
      toast,
      workspaceStore,
    ],
  );

  const handleOpenFolder = useCallback(async () => {
    if (!adapter.workspace.isSupported) {
      toast.show({ kind: "error", text: t("app.workspace.folderAccessUnsupported") });
      return;
    }
    const approvedEdits = await confirmUnsavedChangesInAllDocuments();
    if (!approvedEdits) {
      return;
    }
    try {
      const opened = await pickFolder();
      if (!opened) {
        return;
      }
      setIsLoading(true);
      const isNewestOpen = beginOpen();
      if (opened.accessMode !== "fallback") {
        const read = await readWorkspaceFile(opened);
        if (!isNewestOpen()) {
          return;
        }
        if (read.status === "ok") {
          const record = workspaceStore.workspaceForFile(opened);
          const restored = new Map([[opened.id, { status: "restored" as const, folder: opened }]]);
          if (await openStoredWorkspace(record, { interactive: true, approvedEdits, restored, isNewestOpen })) {
            setIsSidebarOpen(true);
          }
          return;
        }
        if (read.status === "unreadable") {
          toast.show({ kind: "info", text: describeUnreadableFile(opened.name) });
        }
      }
      const tree = await adapter.workspace.readTree(opened);
      const folder: OpenFolder = { id: opened.id, name: opened.name, folder: opened, status: "ready", tree };
      const wasAdopted = await adoptWorkspace(() => {
        if (!isNewestOpen()) {
          return null;
        }
        // The workspace that is exactly this folder, which has no other folder.
        const record = workspaceStore.openFolder(opened);
        return withLocations(record, [folder]);
      }, approvedEdits);
      if (wasAdopted) {
        // Shows the files of the folder the user just picked, also where the explorer is a drawer.
        setIsSidebarOpen(true);
      }
    } catch (err) {
      console.error("Failed to open folder:", err);
      toast.show({ kind: "error", text: failureText(t("failures.operations.pickFolder"), err) });
    } finally {
      setIsLoading(false);
    }
  }, [
    adapter.workspace,
    adoptWorkspace,
    beginOpen,
    confirmUnsavedChangesInAllDocuments,
    openStoredWorkspace,
    pickFolder,
    readWorkspaceFile,
    toast,
    workspaceStore,
  ]);

  const restoreLastWorkspace = useCallback(async () => {
    try {
      const migrated = await workspaceStore.migrateLegacyFolder(adapter.workspace);
      const last = workspaceStore.lastWorkspace();
      if (!last) {
        if (migrated?.status === "unavailable") {
          toast.show({ kind: "info", text: t("failures.reopenFolder", { name: migrated.name }) });
        }
        return;
      }
      await openStoredWorkspace(last, {
        interactive: false,
        restored: migrated ? new Map([[LEGACY_FOLDER_ID, migrated]]) : undefined,
      });
    } catch (err) {
      console.error("Failed to restore the last workspace:", err);
      toast.show({ kind: "error", text: failureText(t("failures.operations.restoreWorkspace"), err) });
    } finally {
      setIsLoading(false);
    }
  }, [adapter.workspace, openStoredWorkspace, toast, workspaceStore]);

  useEffect(() => {
    if (!adapter.workspace.isSupported || startupRestoreRef.current) {
      return;
    }
    startupRestoreRef.current = restoreLastWorkspace();
  }, [adapter.workspace.isSupported, restoreLastWorkspace]);

  /**
   * Switches to a remembered workspace, asking for any folder permission it needs.
   *
   * @returns Whether it is the open workspace now.
   */
  const handleOpenWorkspace = useCallback(
    async (workspaceId: string): Promise<boolean> => {
      const record = workspaceStore.workspace(workspaceId);
      if (!record) {
        return false;
      }
      if (workspaceRef.current?.id === workspaceId) {
        return true;
      }
      const approvedEdits = await confirmUnsavedChangesInAllDocuments();
      if (!approvedEdits) {
        return false;
      }
      try {
        if (await openStoredWorkspace(record, { interactive: true, approvedEdits })) {
          setIsSidebarOpen(true);
          return true;
        }
      } catch (err) {
        console.error("Failed to open the workspace:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.openWorkspace"), err) });
      }
      return false;
    },
    [confirmUnsavedChangesInAllDocuments, openStoredWorkspace, toast, workspaceStore],
  );

  /**
   * Closes the open workspace and shows the start screen, after asking about unsaved edits. Its tabs
   * stay in its session for the next time it opens.
   *
   * @returns Whether no workspace is open now; false when the user kept their unsaved edits instead.
   */
  const handleCloseWorkspace = useCallback(async (): Promise<boolean> => {
    const current = workspaceRef.current;
    if (!current) {
      return true;
    }
    if (!(await confirmUnsavedChangesInAllDocuments())) {
      return false;
    }
    workspaceStore.markClosed(current.id);
    setRecentFolders((known) => new Map(known).set(current.id, summarizeFolders(current.folders)));
    sessionRestoreRef.current = null;
    setWorkspace(null);
    setExpandedKeys(new Set());
    dispatchDocuments({ type: "close", keys: documentsRef.current.documents.map((doc) => doc.key) });
    return true;
  }, [confirmUnsavedChangesInAllDocuments, workspaceStore]);

  /** Takes a workspace out of Recent without forgetting it; opening it again puts it back. */
  const handleRemoveFromRecent = useCallback(
    (workspaceId: string) => {
      workspaceStore.hideFromRecent(workspaceId);
      rerenderStore();
    },
    [workspaceStore],
  );

  /** Shows a workspace's page in Settings. */
  const showManaged = useCallback((workspaceId: string) => {
    setManagedId(workspaceId);
    setSettingsSection("workspaces");
  }, []);

  /**
   * Creates a workspace on the device from a picked folder, even one that already is a workspace, and
   * shows its page without opening it.
   */
  const handleNewWorkspace = useCallback(async () => {
    if (!adapter.workspace.isSupported) {
      toast.show({ kind: "error", text: t("app.workspace.folderAccessUnsupported") });
      return;
    }
    try {
      const picked = await pickFolder();
      if (!picked) {
        return;
      }
      const record = workspaceStore.createWorkspace(picked);
      setRecentFolders((known) =>
        new Map(known).set(record.id, [{ id: picked.id, name: picked.name, status: "ready" }]),
      );
      showManaged(record.id);
    } catch (err) {
      console.error("Failed to create a workspace:", err);
      toast.show({ kind: "error", text: failureText(t("failures.operations.createWorkspace"), err) });
    }
  }, [adapter.workspace, pickFolder, showManaged, toast, workspaceStore]);

  /**
   * Forgets a workspace and its session after asking, closing it first when it is open, and shows the
   * next workspace's page by name, the one before it for the last, or Appearance once none is left.
   * Its folders and any `.vista/workspace.json` stay on disk.
   */
  const handleDeleteWorkspace = useCallback(
    async (workspaceId: string) => {
      const record = workspaceStore.workspace(workspaceId);
      if (!record) {
        return;
      }
      const confirmed = await toast.confirm({
        title: t("app.workspace.delete.title", { name: record.name }),
        message: t("app.workspace.delete.message"),
        confirmLabel: t("common.delete"),
        destructive: true,
      });
      if (!confirmed) {
        return;
      }
      // An open of it still under way would otherwise finish while this waits, and its tabs would stay.
      deletingIdsRef.current.add(workspaceId);
      let unusedFolderIds: string[];
      let nextId: string | null;
      try {
        if (workspaceRef.current?.id === workspaceId && !(await handleCloseWorkspace())) {
          return;
        }
        // A rewrite of its file still under way finishes first, so nothing writes for it afterwards.
        await fileWriteRef.current;
        const others = workspaceStore.allWorkspaces();
        const index = others.findIndex((other) => other.id === workspaceId);
        nextId = (others[index + 1] ?? others[index - 1])?.id ?? null;
        ({ unusedFolderIds } = workspaceStore.removeWorkspace(workspaceId));
      } finally {
        deletingIdsRef.current.delete(workspaceId);
      }
      rememberReadFile(workspaceId, null);
      setManaged((page) => (page?.workspace.id === workspaceId ? null : page));
      if (managedId === workspaceId) {
        setManagedId(nextId);
      }
      setRecentFolders((known) => {
        const next = new Map(known);
        next.delete(workspaceId);
        return next;
      });
      await Promise.all(
        unusedFolderIds.map(async (folderId) => {
          try {
            await adapter.workspace.forgetFolder(folderId);
          } catch (err) {
            // The workspace is gone either way; the host keeping a record of the folder is harmless.
            console.warn("Failed to forget a folder:", err);
          }
        }),
      );
    },
    [adapter.workspace, handleCloseWorkspace, managedId, rememberReadFile, toast, workspaceStore],
  );

  // The page being read, so a read the user has since left behind is dropped.
  const managedLoadRef = useRef<object | null>(null);
  /**
   * Reads a workspace that isn't open for its page: its folders, without asking for permission, and
   * for one kept in its folder, its file, as opening it would. Its fields stay disabled until then.
   *
   * @param restored - Folders already restored, by id, such as the home folder just allowed.
   */
  const loadManaged = useCallback(
    async (workspaceId: string, restored?: ReadonlyMap<string, RestoreFolderResult>) => {
      const record = workspaceStore.workspace(workspaceId);
      if (!record) {
        setManagedId(null);
        return;
      }
      const load = {};
      managedLoadRef.current = load;
      setManaged((page) =>
        page?.workspace.id === workspaceId
          ? { ...page, lock: "loading" }
          : { workspace: withLocations(record, []), lock: "loading" },
      );
      try {
        const restore = async (id: string) => restored?.get(id) ?? (await restoreFolder(id, { interactive: false }));
        const read = await readStoredWorkspace(record, restore, () => managedLoadRef.current === load);
        if (read.kind === "stale") {
          return;
        }
        const { target, slots, readFile } =
          read.kind === "read"
            ? read
            : {
                target: record,
                slots: await Promise.all(
                  record.folderIds.map(async (id): Promise<FolderSlot> => ({
                    kind: "folder",
                    id,
                    result: await restore(id),
                  })),
                ),
                readFile: null,
              };
        if (managedLoadRef.current !== load) {
          return;
        }
        managedLoadRef.current = null;
        if (readFile !== null) {
          rememberReadFile(target.id, readFile);
        }
        const results = slots.flatMap((slot): [string, RestoreFolderResult][] =>
          slot.kind === "folder" ? [[slot.id, slot.result]] : [],
        );
        setRecentFolders((known) => new Map(known).set(record.id, summarizeRestored(results)));
        const folders = slots.map((slot) => {
          if (slot.kind === "missing") {
            return missingFolder(slot.location);
          }
          const entry = toPageFolder(slot.id, slot.result);
          return slot.location === undefined ? entry : { ...entry, location: slot.location };
        });
        const homeStatus = folders[0]?.status;
        let lock: WorkspaceLock = null;
        if (read.kind === "unreadable") {
          lock = "unreadable";
        } else if (target.storage === "folder" && homeStatus !== "ready") {
          lock = homeStatus === "needs-permission" ? "needs-permission" : "unavailable";
        }
        setManaged({ workspace: withLocations(target, folders), lock });
      } catch (err) {
        if (managedLoadRef.current !== load) {
          return;
        }
        managedLoadRef.current = null;
        console.error("Failed to read the workspace:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.readWorkspace"), err) });
        setManaged(null);
        setManagedId(null);
      }
    },
    [readStoredWorkspace, rememberReadFile, restoreFolder, toast, workspaceStore],
  );

  const currentWorkspace: RecentWorkspace | null = workspace && {
    id: workspace.id,
    name: workspace.name,
    icon: workspace.icon,
    color: workspace.color,
    folders: summarizeFolders(workspace.folders),
  };
  const recents: RecentWorkspace[] = workspaceStore.recentWorkspaces().map((record) =>
    currentWorkspace?.id === record.id
      ? currentWorkspace
      : {
          id: record.id,
          name: record.name,
          icon: record.icon,
          color: record.color,
          folders: recentFolders.get(record.id) ?? null,
          lastOpenedAt: record.lastOpenedAt,
        },
  );
  // Every workspace, by name, while Settings lists them in its navigation.
  const managedWorkspaces: ManagedWorkspace[] =
    settingsSection !== null
      ? workspaceStore.allWorkspaces().map((record) => {
          const isOpen = currentWorkspace?.id === record.id;
          const folders = isOpen ? currentWorkspace.folders : (recentFolders.get(record.id) ?? null);
          const { id, name, icon, color } = record;
          return { id, name, icon, color, folders, status: managedStatusOf(folders, isOpen) };
        })
      : [];
  const unknownRecentIds = [
    ...new Set([...recents, ...managedWorkspaces].flatMap((recent) => (recent.folders === null ? [recent.id] : []))),
  ].join("\n");

  // Looks up the folders of the workspaces Vista hasn't opened or restored in this run, without
  // asking for permission, so their entries and items in Settings can name them.
  const probedRecentIdsRef = useRef(new Set<string>());
  useEffect(() => {
    if (isLoading || unknownRecentIds === "") {
      return;
    }
    for (const workspaceId of unknownRecentIds.split("\n")) {
      const record = workspaceStore.workspace(workspaceId);
      if (!record || probedRecentIdsRef.current.has(workspaceId)) {
        continue;
      }
      probedRecentIdsRef.current.add(workspaceId);
      const probe = async () => {
        try {
          const results = await Promise.all(
            record.folderIds.map(async (id): Promise<[string, RestoreFolderResult]> => [
              id,
              await restoreFolder(id, { interactive: false }),
            ]),
          );
          setRecentFolders((known) =>
            known.has(workspaceId) ? known : new Map(known).set(workspaceId, summarizeRestored(results)),
          );
        } catch (err) {
          // The entry still opens; it only goes without its folder names.
          console.warn("Failed to look up a workspace's folders:", err);
        }
      };
      void probe();
    }
  }, [isLoading, restoreFolder, unknownRecentIds, workspaceStore]);

  const handleChangeWorkspaceDetails = useCallback(
    (changes: WorkspaceDetails, workspaceId?: string) => {
      const current = targetWorkspace(workspaceId);
      if (!current || !workspaceStore.updateDetails(current.id, changes)) {
        return;
      }
      updateWorkspace(current.id, (previous) => ({ ...previous, ...changes }));
    },
    [targetWorkspace, updateWorkspace, workspaceStore],
  );

  /** Where a folder is from the home folder, as the host says or, when it can't, beside it. */
  const locateFolder = useCallback(
    async (home: WorkspaceFolder, entry: OpenFolder): Promise<string> => {
      const found =
        entry.folder && adapter.workspace.relativeLocation
          ? await adapter.workspace.relativeLocation(home, entry.folder)
          : null;
      return found ?? `../${entry.name}`;
    },
    [adapter.workspace],
  );

  const writeWorkspaceFile = useCallback(
    async (home: WorkspaceFolder, text: string) => {
      try {
        await adapter.workspace.createDirectory(home, WORKSPACE_FILE_DIRECTORY);
      } catch {
        // Usually it exists already; any real problem fails the write below, which says why.
      }
      await adapter.workspace.writeFile(home, WORKSPACE_FILE_PATH, encodeText(text, false));
    },
    [adapter.workspace],
  );

  /** Writes a workspace's details to its file once they differ from what was read or written there. */
  const syncWorkspaceFile = useCallback(
    (target: OpenWorkspace | null, lock: WorkspaceLock) => {
      const home = target?.folders[0]?.folder;
      if (!target || target.storage !== "folder" || !home || lock !== null) {
        return;
      }
      const text = serializeWorkspaceFile(describeWorkspaceFile(target), fileFieldsRef.current.get(target.id));
      const written = writtenFileRef.current;
      if (written.get(target.id) === text) {
        return;
      }
      written.set(target.id, text);
      void queueFileWrite(async () => {
        // A change queued before this one may have moved the details out of this folder, or to another workspace.
        const record = workspaceStore.workspace(target.id);
        if (record?.storage !== "folder" || record.folderIds[0] !== home.id) {
          if (written.get(target.id) === text) {
            written.delete(target.id);
          }
          return;
        }
        try {
          await writeWorkspaceFile(home, text);
        } catch (err) {
          console.error("Failed to save the workspace details:", err);
          if (written.get(target.id) === text) {
            written.delete(target.id);
          }
          toast.show({ kind: "error", text: describeFileWriteFailure(home.name, err) });
        }
      });
    },
    [queueFileWrite, toast, workspaceStore, writeWorkspaceFile],
  );
  useEffect(() => syncWorkspaceFile(workspace, null), [syncWorkspaceFile, workspace]);
  useEffect(() => syncWorkspaceFile(managed?.workspace ?? null, managed?.lock ?? null), [managed, syncWorkspaceFile]);

  const handleChangeStorage = useCallback(
    async (next: WorkspaceStorage, workspaceId?: string) => {
      const current = targetWorkspace(workspaceId);
      const home = current?.folders[0];
      if (!current || !home?.folder || current.storage === next) {
        return;
      }
      const homeFolder = home.folder;
      if (next === "folder") {
        try {
          const located = new Map<string, string>();
          for (const entry of current.folders.slice(1)) {
            // oxlint-disable-next-line eslint/no-await-in-loop -- a workspace has few folders
            located.set(entry.id, await locateFolder(homeFolder, entry));
          }
          const collision = findSharedLocation(current.folders, located);
          if (collision) {
            toast.show({
              kind: "info",
              text: t("app.workspace.storage.sharedLocation", { name: collision.name, location: collision.location }),
            });
            return;
          }
          // The home folder may already hold another workspace's details, which are replaced only when the user says so.
          const existing = await readWorkspaceFile(homeFolder);
          if (existing.status === "unreadable") {
            toast.show({
              kind: "info",
              text: t("app.workspace.storage.unreadable", { name: home.name }),
            });
            return;
          }
          if (existing.status === "ok") {
            const other = existing.details.name;
            const isReplacing = await toast.confirm({
              title: t("app.workspace.storage.replace.title", { name: home.name, other }),
              message: t("app.workspace.storage.replace.message", { other }),
              confirmLabel: t("app.workspace.storage.replace.confirm"),
              cancelLabel: t("app.workspace.storage.replace.keep"),
              destructive: true,
            });
            if (!isReplacing || targetWorkspace(current.id) === null) {
              return;
            }
          }
          const folders = current.folders.map((entry) => ({
            ...entry,
            location: located.get(entry.id) ?? HOME_FOLDER_LOCATION,
          }));
          const text = serializeWorkspaceFile(describeWorkspaceFile({ ...current, folders }));
          // Queued with the automatic writes, and taking the file over before the next one runs, so a write
          // another workspace queued meanwhile finds it no longer holds the file.
          const isStored = await queueFileWrite(async () => {
            if (workspaceStore.workspace(current.id)?.folderIds[0] !== homeFolder.id) {
              return false;
            }
            await writeWorkspaceFile(homeFolder, text);
            // Two workspaces reading one file would become copies of each other, so the one it held keeps its details here.
            for (const other of workspaceStore.allWorkspaces()) {
              if (other.id !== current.id && other.storage === "folder" && other.folderIds[0] === homeFolder.id) {
                workspaceStore.storeOnDevice(other.id);
                rememberReadFile(other.id, null);
                updateWorkspace(other.id, withoutLocations);
              }
            }
            workspaceStore.storeInFolder(
              current.id,
              Object.fromEntries([...located].map(([folderId, location]) => [location, folderId])),
            );
            // The file is this workspace's own now, so a field another workspace left in it isn't kept.
            rememberReadFile(current.id, { text, fields: {} });
            return true;
          });
          if (!isStored) {
            return;
          }
          updateWorkspace(current.id, (previous) => ({
            ...previous,
            storage: "folder",
            folders: previous.folders.map((entry, index) => ({
              ...entry,
              location: index === 0 ? HOME_FOLDER_LOCATION : (located.get(entry.id) ?? `../${entry.name}`),
            })),
          }));
        } catch (err) {
          console.error("Failed to store the workspace details in its folder:", err);
          toast.show({ kind: "error", text: describeFileWriteFailure(home.name, err) });
        }
        return;
      }
      const confirmed = await toast.confirm({
        title: t("app.workspace.storage.toDevice.title"),
        message: t("app.workspace.storage.toDevice.message", { path: `${home.name}/${WORKSPACE_FILE_PATH}` }),
        confirmLabel: t("app.workspace.storage.toDevice.confirm"),
        destructive: true,
      });
      if (!confirmed) {
        return;
      }
      try {
        // Queued so a rewrite queued before it can't bring the file back after it is deleted, and one queued
        // after it finds the details kept on this device.
        await queueFileWrite(async () => {
          const record = workspaceStore.workspace(current.id);
          // A takeover queued before this one gave the file to another workspace, whose file stays.
          if (record?.storage !== "folder" || record.folderIds[0] !== homeFolder.id) {
            return;
          }
          if (await adapter.workspace.stat(homeFolder, WORKSPACE_FILE_PATH)) {
            await adapter.workspace.remove(homeFolder, WORKSPACE_FILE_PATH);
          }
          workspaceStore.storeOnDevice(current.id);
        });
      } catch (err) {
        console.error("Failed to delete the workspace file:", err);
        toast.show({
          kind: "error",
          text: failureText(
            t("failures.operations.deleteDetails", { path: `${home.name}/${WORKSPACE_FILE_PATH}` }),
            err,
          ),
        });
        return;
      }
      rememberReadFile(current.id, null);
      updateWorkspace(current.id, withoutLocations);
    },
    [
      adapter.workspace,
      locateFolder,
      queueFileWrite,
      readWorkspaceFile,
      rememberReadFile,
      targetWorkspace,
      toast,
      updateWorkspace,
      workspaceStore,
      writeWorkspaceFile,
    ],
  );

  const handleAddFolder = useCallback(
    async (workspaceId?: string) => {
      const current = targetWorkspace(workspaceId);
      if (!current) {
        return;
      }
      try {
        const picked = await pickFolder();
        if (!picked) {
          return;
        }
        const reachable = current.folders.flatMap((entry) => (entry.folder ? [entry.folder] : []));
        const home = current.folders[0]?.folder;
        // Only a workspace stored in its folder records where each folder is.
        const location =
          current.storage === "folder" && home
            ? await locateFolder(home, { id: picked.id, name: picked.name, folder: picked, status: "ready", tree: [] })
            : undefined;
        let refusal: string | null;
        if (current.folders.some((entry) => entry.id === picked.id)) {
          refusal = t("app.workspace.alreadyPart", { name: picked.name });
        } else if (location !== undefined && home && current.folders.some((entry) => entry.location === location)) {
          refusal = t("app.workspace.storage.sharedLocationRefusal", { name: picked.name, location, home: home.name });
        } else {
          refusal =
            describeUnrememberedFolder(current, picked) ??
            (await checkFolderOverlap(adapter.workspace, reachable, picked));
        }
        if (refusal) {
          toast.show({ kind: "error", text: refusal });
          // A folder picked for the first time was remembered; nothing uses it now.
          if (!workspaceStore.isFolderUsed(picked.id)) {
            await adapter.workspace.forgetFolder(picked.id);
          }
          return;
        }
        // Only the open workspace's folders show their files; it may have opened while the folder was checked.
        const isOpen = current.id === workspaceRef.current?.id;
        const tree = isOpen ? await adapter.workspace.readTree(picked) : [];
        if (targetWorkspace(current.id) === null) {
          return;
        }
        const added: OpenFolder = { id: picked.id, name: picked.name, folder: picked, status: "ready", tree, location };
        workspaceStore.addFolder(current.id, picked.id, location);
        updateWorkspace(current.id, (previous) => ({ ...previous, folders: [...previous.folders, added] }));
        if (isOpen) {
          setIsSidebarOpen(true);
        }
      } catch (err) {
        console.error("Failed to add a folder:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.addFolder"), err) });
      }
    },
    [adapter.workspace, locateFolder, pickFolder, targetWorkspace, toast, updateWorkspace, workspaceStore],
  );

  const handleRemoveFolder = useCallback(
    async (folderId: string, workspaceId?: string) => {
      const current = targetWorkspace(workspaceId);
      const entry = current?.folders.find((candidate) => candidate.id === folderId);
      if (!current || !entry) {
        return;
      }
      if (current.storage === "folder" && current.folders[0]?.id === folderId) {
        toast.show({
          kind: "info",
          text: t("app.workspace.removeFolder.homeRefusal"),
        });
        return;
      }
      const confirmed = await toast.confirm({
        title: t("app.workspace.removeFolder.title", { name: entry.name }),
        message: t("app.workspace.removeFolder.message"),
        confirmLabel: t("common.remove"),
        destructive: true,
      });
      // Only the open workspace's tabs show the folder's files; another workspace may share the folder.
      const isOpen = current.id === workspaceRef.current?.id;
      const keys = isOpen
        ? documentsRef.current.documents.filter((doc) => doc.folderId === folderId).map((doc) => doc.key)
        : [];
      if (!confirmed || !(await closeDocuments(keys))) {
        return;
      }
      const withoutFolder = (previous: OpenWorkspace) => ({
        ...previous,
        folders: previous.folders.filter((candidate) => candidate.id !== folderId),
      });
      // A folder not found at its location keeps the one this device found there before, if any, in the
      // store; it goes too, or it would come back with the workspace's details kept on the device.
      const isMissing = isMissingFolder(entry);
      const record = isMissing ? workspaceStore.workspace(current.id) : undefined;
      const storedId = !isMissing
        ? folderId
        : record?.storage === "folder" &&
            entry.location !== undefined &&
            Object.hasOwn(record.locations, entry.location)
          ? record.locations[entry.location]
          : undefined;
      const removed = storedId === undefined ? null : workspaceStore.removeFolder(current.id, storedId);
      if (!removed && !isMissing) {
        return;
      }
      updateWorkspace(current.id, withoutFolder);
      // Another workspace may hold the folder too; only the open one's explorer shows it.
      if (isOpen && !isMissing) {
        const prefix = documentKey(folderId, "");
        setExpandedKeys((previous) => new Set([...previous].filter((key) => !key.startsWith(prefix))));
      }
      if (removed?.isFolderUnused && storedId !== undefined) {
        try {
          await adapter.workspace.forgetFolder(storedId);
        } catch (err) {
          // Quiet: the folder is out of the workspace; the host only keeps a record it no longer needs.
          console.error("Failed to forget a removed folder:", err);
        }
      }
    },
    [adapter.workspace, closeDocuments, targetWorkspace, toast, updateWorkspace, workspaceStore],
  );

  /** Asks for a folder of the workspace's file that wasn't found here, by its name. */
  const handleLocate = useCallback(
    async (folderId: string) => {
      const current = workspaceRef.current;
      const entry = current?.folders.find((candidate) => candidate.id === folderId);
      const location = entry?.location;
      if (!current || !entry || location === undefined || location === HOME_FOLDER_LOCATION) {
        return;
      }
      try {
        const picked = await pickFolder();
        if (!picked) {
          return;
        }
        const reachable = current.folders.flatMap((candidate) => (candidate.folder ? [candidate.folder] : []));
        let refusal: string | null = null;
        if (picked.name !== entry.name) {
          refusal = t("app.workspace.locate.wrongName", { name: entry.name });
        } else if (current.folders.some((candidate) => candidate.id === picked.id)) {
          refusal = t("app.workspace.alreadyPart", { name: picked.name });
        } else {
          refusal = await checkFolderOverlap(adapter.workspace, reachable, picked);
        }
        if (refusal) {
          toast.show({ kind: "error", text: refusal });
          // A folder picked for the first time was remembered; nothing uses it now.
          if (!workspaceStore.isFolderUsed(picked.id)) {
            await adapter.workspace.forgetFolder(picked.id);
          }
          return;
        }
        const tree = await adapter.workspace.readTree(picked);
        const record = workspaceStore.workspace(current.id);
        if (workspaceRef.current?.id !== current.id || record?.storage !== "folder") {
          return;
        }
        workspaceStore.applyWorkspaceFile(current.id, describeWorkspaceFile(current), {
          ...record.locations,
          [location]: picked.id,
        });
        const found: OpenFolder = { id: picked.id, name: picked.name, folder: picked, status: "ready", tree, location };
        setWorkspace((previous) =>
          previous?.id === current.id
            ? {
                ...previous,
                folders: previous.folders.map((candidate) => (candidate.id === folderId ? found : candidate)),
              }
            : previous,
        );
      } catch (err) {
        console.error("Failed to locate a folder:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.openFolder"), err) });
      }
    },
    [adapter.workspace, pickFolder, toast, workspaceStore],
  );

  const handleAllowAccess = useCallback(
    async (folderId: string) => {
      const current = workspaceRef.current;
      if (!current) {
        return;
      }
      try {
        const result = await restoreFolder(folderId, { interactive: true });
        if (result.status === "needs-permission") {
          return;
        }
        const record = workspaceStore.workspace(current.id);
        if (result.status === "restored" && record?.storage === "folder" && record.folderIds[0] === folderId) {
          // The file in this folder couldn't be read until now, so the workspace opens again from it.
          await openStoredWorkspace(record, { interactive: true, restored: new Map([[folderId, result]]) });
          return;
        }
        const opened = await toOpenFolder(folderId, result);
        setWorkspace((previous) =>
          previous?.id === current.id
            ? {
                ...previous,
                // The folder keeps the location the workspace file gave it.
                folders: previous.folders.map((entry) =>
                  entry.id === folderId ? { ...opened, location: entry.location } : entry,
                ),
              }
            : previous,
        );
      } catch (err) {
        console.error("Failed to allow access to a folder:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.openFolder"), err) });
      }
    },
    [openStoredWorkspace, restoreFolder, toOpenFolder, toast, workspaceStore],
  );

  /** Asks for access to a workspace's home folder from its page, then reads the page again from it. */
  const handlePageAllowAccess = useCallback(
    async (workspaceId: string) => {
      const homeId = workspaceStore.workspace(workspaceId)?.folderIds[0];
      if (homeId === undefined) {
        return;
      }
      if (workspaceRef.current?.id === workspaceId) {
        await handleAllowAccess(homeId);
        return;
      }
      try {
        const result = await restoreFolder(homeId, { interactive: true });
        // The user may have moved on to another page while the host asked, and that page's read stays.
        if (result.status !== "needs-permission" && managedRef.current?.workspace.id === workspaceId) {
          await loadManaged(workspaceId, new Map([[homeId, result]]));
        }
      } catch (err) {
        console.error("Failed to allow access to a folder:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.openFolder"), err) });
      }
    },
    [handleAllowAccess, loadManaged, restoreFolder, toast, workspaceStore],
  );

  const refreshTree = useCallback(
    async (folder: WorkspaceFolder) => {
      try {
        const nodes = await adapter.workspace.readTree(folder);
        if (isStillOpen(folder)) {
          setFolderTree(folder, nodes);
        }
      } catch (err) {
        console.error("Failed to refresh the file list:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.refresh"), err) });
      }
    },
    [adapter.workspace, isStillOpen, setFolderTree, toast],
  );

  /**
   * Reads a file into its tab, opening one when needed and filling it when it was restored and not
   * read yet. A file Vista can't show is reported; resolves to whether the tab now shows it.
   */
  const readIntoTab = useCallback(
    async (folder: WorkspaceFolder, path: string): Promise<boolean> => {
      const folderId = folder.id;
      const name = path.split("/").pop() ?? path;
      try {
        const result = await loadFile(adapter.workspace, {
          workspace: folder,
          path,
          maxBytes: settingsInForce.files.maxOpenSizeMb * BYTES_PER_MB,
        });
        // A folder closed during the read makes this path meaningless, and saving it would write
        // into another folder.
        if (!isStillOpen(folder)) {
          return false;
        }
        switch (result.kind) {
          case "missing":
            toast.show({ kind: "error", text: t("failures.fileGone", { name }) });
            void refreshTree(folder);
            return false;
          case "too-large":
            toast.show({
              kind: "error",
              text: t("app.files.tooLarge", {
                name,
                size: formatMegabytes(result.size),
                limit: settingsInForce.files.maxOpenSizeMb,
              }),
            });
            return false;
          case "binary":
            toast.show({ kind: "error", text: t("app.files.notText", { name }) });
            return false;
          case "loaded":
            break;
        }
        dispatchDocuments({
          type: "open",
          folderId,
          path,
          file: result.file,
          viewMode: opensRaw(name, result.file.content, settingsInForce.files.frontMatter) ? "raw" : undefined,
        });
        if (result.file.isReadOnly) {
          toast.show({
            kind: "info",
            text: t("app.files.notUtf8", { name }),
          });
        }
        return true;
      } catch (err) {
        console.error("Failed to read file:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.open", { name: path }), err) });
        return false;
      }
    },
    [
      adapter.workspace,
      isStillOpen,
      refreshTree,
      settingsInForce.files.frontMatter,
      settingsInForce.files.maxOpenSizeMb,
      toast,
    ],
  );

  /** Opens a file in a tab, or switches to its tab; resolves to whether it is now the active tab. */
  const handleSelectFile = useCallback(
    async ({ folderId, path }: ExplorerEntry): Promise<boolean> => {
      const folder = readyFolder(folderId);
      if (!folder) {
        return false;
      }
      setSettingsSection(null);
      const key = documentKey(folderId, path);
      // Selecting an open file only switches to its tab; reloading it would discard unsaved edits.
      if (documentsRef.current.documents.some((doc) => doc.key === key)) {
        dispatchDocuments({ type: "activate", key });
        return true;
      }
      return readIntoTab(folder, path);
    },
    [readIntoTab, readyFolder],
  );

  // A restored tab reads its file when it is first shown, and closes when the file can't be shown.
  // Each read is kept with the folder it started in: another workspace can restore the same folder id
  // as a new folder while it runs, and a read from the old one must neither block nor close that tab.
  const pendingReadsRef = useRef(new Map<string, WorkspaceFolder>());
  const pendingActive = activeDocument?.isPending ? activeDocument : null;
  useEffect(() => {
    if (!pendingActive) {
      return;
    }
    const { key, folderId, path } = pendingActive;
    const closeIfStillPending = () => {
      if (documentsRef.current.documents.some((doc) => doc.key === key && doc.isPending)) {
        dispatchDocuments({ type: "close", keys: [key] });
      }
    };
    const folder = readyFolder(folderId);
    if (!folder) {
      closeIfStillPending();
      return;
    }
    if (pendingReadsRef.current.get(key) === folder) {
      return;
    }
    pendingReadsRef.current.set(key, folder);
    const read = async () => {
      try {
        if (!(await readIntoTab(folder, path)) && isStillOpen(folder)) {
          closeIfStillPending();
        }
      } finally {
        if (pendingReadsRef.current.get(key) === folder) {
          pendingReadsRef.current.delete(key);
        }
      }
    };
    void read();
  }, [isStillOpen, pendingActive, readIntoTab, readyFolder]);

  // The session follows every change to the tabs and expanded folders, so leaving keeps it.
  useEffect(() => {
    if (!workspace || sessionRestoreRef.current !== null) {
      return;
    }
    const session = describeSession(workspace, documentsState, expandedKeys);
    const serialized = JSON.stringify([workspace.id, session]);
    if (serialized === savedSessionRef.current) {
      return;
    }
    savedSessionRef.current = serialized;
    workspaceStore.saveSession(workspace.id, session);
  }, [documentsState, expandedKeys, workspace, workspaceStore]);

  const isRecheckingRef = useRef(false);
  /** Whether a recheck was asked for while one ran, so it runs once more after, as after Replace All writes. */
  const isRecheckAskedRef = useRef(false);

  /**
   * Compares the tree and each open tab with the disk, since other programs change files while
   * Vista is in the background. A clean tab reloads; a tab with unsaved edits, or whose file is
   * gone, is marked, and saving it later asks before overwriting.
   */
  const recheckDisk = useCallback(async () => {
    if (isRecheckingRef.current) {
      isRecheckAskedRef.current = true;
      return;
    }
    isRecheckingRef.current = true;
    try {
      do {
        isRecheckAskedRef.current = false;
        // oxlint-disable-next-line eslint/no-await-in-loop -- a pass asked for during the last one runs after it
        await recheckOnce();
      } while (isRecheckAskedRef.current);
    } finally {
      isRecheckingRef.current = false;
    }

    async function recheckOnce() {
      const folders = workspaceRef.current?.folders.flatMap((entry) => (entry.folder ? [entry.folder] : [])) ?? [];
      if (folders.length === 0) {
        return;
      }
      await Promise.all(
        folders.map(async (folder) => {
          try {
            const nodes = await adapter.workspace.readTree(folder);
            if (isStillOpen(folder)) {
              setFolderTree(folder, nodes);
            }
          } catch (err) {
            // Quiet: the user did not ask for this refresh, and the tree on screen is still usable.
            console.warn("Failed to refresh the file list:", err);
          }
        }),
      );
      const maxBytes = settingsInForce.files.maxOpenSizeMb * BYTES_PER_MB;
      const marked: OpenDocument[] = [];
      await Promise.all(
        documentsRef.current.documents.map(async (doc) => {
          const target = folders.find((folder) => folder.id === doc.folderId);
          // A tab not read yet has nothing to compare; it reads the disk when shown.
          if (!target || doc.isPending) {
            return;
          }
          try {
            const stat = await adapter.workspace.stat(target, doc.path);
            if (!isStillOpen(target) || (stat !== null && isSameStat(stat, doc.diskStat))) {
              return;
            }
            reportPendingEdits();
            const current = documentsRef.current.documents.find((candidate) => candidate.key === doc.key);
            if (!current) {
              return;
            }
            if (stat !== null && !current.isDirty) {
              const result = await loadFile(adapter.workspace, { workspace: target, path: doc.path, maxBytes });
              if (!isStillOpen(target)) {
                return;
              }
              if (result.kind === "loaded") {
                reportPendingEdits();
                // The reducer keeps the buffer if it was edited during the read, and marks it, and ignores
                // the result if a save changed the version during the read.
                dispatchDocuments({ type: "reloaded", key: doc.key, expected: current.diskStat, file: result.file });
                return;
              }
              dispatchDocuments({ type: "diskChanged", key: doc.key, stat: result.kind === "missing" ? null : stat });
            } else {
              dispatchDocuments({ type: "diskChanged", key: doc.key, stat });
            }
            if (stat === null) {
              // The file is gone, so what the device keeps about its table goes too.
              tableStore.remove({ folderId: doc.folderId, path: doc.path });
            }
            if (current.externalChange === null) {
              marked.push(current);
            }
          } catch (err) {
            // Quiet for the same reason: the tab still shows what was read, and the next focus checks again.
            console.warn("Failed to check a file on disk:", err);
          }
        }),
      );
      if (marked.length > 0) {
        toast.show({ kind: "info", text: describeExternalChanges(marked) });
      }
    }
  }, [
    adapter.workspace,
    isStillOpen,
    reportPendingEdits,
    setFolderTree,
    settingsInForce.files.maxOpenSizeMb,
    tableStore,
    toast,
  ]);

  useEffect(() => {
    const handleFocus = () => void recheckDisk();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void recheckDisk();
      }
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [recheckDisk]);

  const handleContentChange = useCallback(
    (key: string, content: string) => dispatchDocuments({ type: "edit", key, content }),
    [],
  );

  const handleViewModeChange = useCallback(
    (viewMode: ViewMode) => {
      if (activeDocumentKey) {
        reportPendingEdits();
        dispatchDocuments({ type: "setViewMode", key: activeDocumentKey, viewMode });
      }
    },
    [activeDocumentKey, reportPendingEdits],
  );

  const saveActiveDocument = useCallback(async () => {
    if (activeDocumentKey) {
      await saveDocument(activeDocumentKey);
    }
  }, [activeDocumentKey, saveDocument]);

  const closeActiveDocument = useCallback(async () => {
    if (activeDocumentKey) {
      await closeDocuments([activeDocumentKey]);
    }
  }, [activeDocumentKey, closeDocuments]);

  const handleCreateFile = useCallback(
    async ({ folderId, path: parentPath }: ExplorerEntry, name: string) => {
      const folder = readyFolder(folderId);
      if (!folder) {
        return;
      }
      try {
        await adapter.workspace.createFile(folder, joinWorkspacePath(parentPath, name));
        searchFileChanged(folder, joinWorkspacePath(parentPath, name));
        await refreshTree(folder);
      } catch (err) {
        console.error("Failed to create file:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.create", { name }), err) });
      }
    },
    [adapter.workspace, readyFolder, refreshTree, searchFileChanged, toast],
  );

  const handleCreateDirectory = useCallback(
    async ({ folderId, path: parentPath }: ExplorerEntry, name: string) => {
      const folder = readyFolder(folderId);
      if (!folder) {
        return;
      }
      try {
        await adapter.workspace.createDirectory(folder, joinWorkspacePath(parentPath, name));
        await refreshTree(folder);
      } catch (err) {
        console.error("Failed to create folder:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.create", { name }), err) });
      }
    },
    [adapter.workspace, readyFolder, refreshTree, toast],
  );

  const handleRename = useCallback(
    async ({ folderId, path: fromPath }: ExplorerEntry, toPath: string) => {
      const folder = readyFolder(folderId);
      if (!folder) {
        return;
      }
      try {
        await adapter.workspace.move(folder, fromPath, toPath);
        reportPendingEdits();
        dispatchDocuments({ type: "move", folderId, fromPath, toPath });
        tableStore.move({ folderId, from: fromPath, to: toPath });
        searchMoved(folder, fromPath, toPath);
        await refreshTree(folder);
      } catch (err) {
        console.error("Failed to rename entry:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.rename", { name: fromPath }), err) });
      }
    },
    [adapter.workspace, readyFolder, refreshTree, reportPendingEdits, searchMoved, tableStore, toast],
  );

  const handleDelete = useCallback(
    async ({ folderId, path }: ExplorerEntry) => {
      const folder = readyFolder(folderId);
      const tree = workspaceRef.current?.folders.find((entry) => entry.id === folderId)?.tree ?? [];
      if (!folder) {
        return;
      }
      const node = findTreeNode(tree, path);
      const name = node?.name ?? path;
      const isDirectory = node?.kind === "directory";
      reportPendingEdits();
      const dirtyDocuments = findAffectedDocuments(documentsRef.current, { folderId, path }).filter(
        (doc) => doc.isDirty,
      );
      const deletionMessage = isDirectory ? t("app.files.delete.folderMessage") : t("app.files.delete.fileMessage");
      try {
        const confirmed = await toast.confirm({
          title: t("app.files.delete.title", { name }),
          message: [deletionMessage, describeLostEdits(dirtyDocuments)].filter(Boolean).join(" "),
          confirmLabel: t("common.delete"),
          destructive: true,
        });
        if (!confirmed) {
          return;
        }
        await adapter.workspace.remove(folder, path);
        tableStore.remove({ folderId, path });
        searchRemoved(folder, path);
        const deletedDocuments = findAffectedDocuments(documentsRef.current, { folderId, path });
        if (deletedDocuments.length > 0) {
          toast.show({ kind: "info", text: describeDeletedDocuments(deletedDocuments) });
          dispatchDocuments({ type: "close", keys: deletedDocuments.map((doc) => doc.key) });
        }
        await refreshTree(folder);
      } catch (err) {
        console.error("Failed to delete entry:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.delete", { name: path }), err) });
      }
    },
    [adapter.workspace, readyFolder, refreshTree, reportPendingEdits, searchRemoved, tableStore, toast],
  );

  const openFind = useCallback((mode: FindMode) => {
    setFind((previous) => ({ mode, focusRequest: (previous?.focusRequest ?? 0) + 1 }));
  }, []);

  // Every file of every reachable folder, for the go-to picker.
  const { goToFiles, goToEntries } = useMemo(() => {
    const files: GoToFile[] = [];
    const entries = new Map<string, ExplorerEntry>();
    for (const entry of workspace?.folders ?? []) {
      for (const path of listFilePaths(entry.tree)) {
        const key = documentKey(entry.id, path);
        files.push({ key, label: `${entry.name}/${path}` });
        entries.set(key, { folderId: entry.id, path });
      }
    }
    return { goToFiles: files, goToEntries: entries };
  }, [workspace]);

  /**
   * Opens the file a go-to request names, or stays in the current one, and moves the raw editor's
   * cursor to the requested position. A position needs the raw view, so the tab switches to it.
   */
  const handleGoTo = useCallback(
    async ({ fileKey, line, column }: GoToRequest) => {
      setGoToQuery(null);
      let key = activeDocumentKey;
      if (fileKey !== null) {
        const entry = goToEntries.get(fileKey);
        if (!entry || !(await handleSelectFile(entry))) {
          return;
        }
        key = fileKey;
      }
      if (key === null || line === undefined) {
        return;
      }
      reportPendingEdits();
      dispatchDocuments({ type: "setViewMode", key, viewMode: "raw" });
      setPendingJump({ key, position: { line, column } });
    },
    [activeDocumentKey, goToEntries, handleSelectFile, reportPendingEdits],
  );

  /**
   * Opens a search result: a match with a place in the text opens in the raw view with the match
   * selected, as Go to Line does; a file's row, or a match in its name or path, opens the file as it
   * would from the explorer.
   */
  const handleOpenSearchResult = useCallback(
    async (file: FileResult, match: FieldMatch | null) => {
      if (!isDesktopViewport()) {
        setIsSidebarOpen(false);
      }
      if (!(await handleSelectFile({ folderId: file.folderId, path: file.path }))) {
        return;
      }
      const location = match?.location;
      if (location?.kind !== "text") {
        return;
      }
      const key = documentKey(file.folderId, file.path);
      reportPendingEdits();
      dispatchDocuments({ type: "setViewMode", key, viewMode: "raw" });
      setPendingJump({
        key,
        position: {
          line: location.line,
          column: location.column,
          // A match whose text differs from the file's, as in a CSV header, opens at its field's start.
          length: match?.isReplaceable ? match.length : undefined,
        },
      });
    },
    [handleSelectFile, reportPendingEdits],
  );

  /** Opens each of several search results' files in a tab, asking first past `MAX_TABS_UNASKED`. */
  const handleOpenSearchResults = useCallback(
    async (files: FileResult[]) => {
      // The folders the results came from, so a folder closed or replaced while the batch runs, or while the
      // question shows, stops it rather than opening a file of the same path in another folder.
      const folders = files.map((file) => readyFolder(file.folderId));
      if (
        files.length > MAX_TABS_UNASKED &&
        !(await toast.confirm({
          message: t("search.openFiles", { count: files.length }),
          confirmLabel: t("common.open"),
        }))
      ) {
        return;
      }
      if (!isDesktopViewport()) {
        setIsSidebarOpen(false);
      }
      for (const [index, file] of files.entries()) {
        const folder = folders[index];
        if (!folder || !isStillOpen(folder)) {
          return;
        }
        // One at a time, so the tabs open in the results' order; a file that fails has been reported, and the
        // rest still open.
        // oxlint-disable-next-line eslint/no-await-in-loop -- the order of the tabs follows the results
        await handleSelectFile({ folderId: file.folderId, path: file.path });
      }
    },
    [handleSelectFile, isStillOpen, readyFolder, toast],
  );

  /**
   * Replaces the shown matches in their files after asking, as `docs/specs/search.md`, "Replacing across
   * files", describes, and reports what was done.
   *
   * @returns The files left as they were, with why, or null when the user said no.
   */
  const handleReplaceInFiles = useCallback(
    async (files: FileResult[], spec: ReplaceSpec): Promise<readonly ReplaceSkip[] | null> => {
      const replaceable = files.filter((file) => file.matches.some(isReplaceableMatch));
      const matchTotal = replaceable.reduce((sum, file) => sum + file.matches.filter(isReplaceableMatch).length, 0);
      const counts = (matches: number, fileCount: number) => ({
        matches: t("search.matchCount", { count: matches }),
        files: t("search.fileCount", { count: fileCount }),
      });
      if (
        !(await toast.confirm({
          message: t("search.replace.confirm", counts(matchTotal, replaceable.length)),
          confirmLabel: t("search.replace.all"),
        }))
      ) {
        return null;
      }
      const results = await replaceInFiles({
        workspace: adapter.workspace,
        files: replaceable,
        replace: createReplacer(spec),
        folderOf: readyFolder,
        hasUnsavedEdits: (folderId, path) => {
          reportPendingEdits();
          return documentsRef.current.documents.some((doc) => doc.key === documentKey(folderId, path) && doc.isDirty);
        },
        onWritten: searchFileChanged,
      });
      let replacedMatches = 0;
      let replacedFiles = 0;
      const skipped: ReplaceSkip[] = [];
      for (const { file, outcome } of results) {
        if (outcome.kind === "replaced") {
          replacedMatches += outcome.count;
          replacedFiles += 1;
        } else if (outcome.kind === "failed") {
          const name = file.path.split("/").at(-1) ?? file.path;
          skipped.push({ file, reason: failureText(t("failures.operations.save", { name }), outcome.error) });
        } else if (outcome.reason !== "read-only") {
          // A read-only file's row already says so.
          skipped.push({ file, reason: t(`search.replace.skipped.${outcome.reason}`) });
        }
      }
      if (replacedFiles > 0) {
        toast.show({ kind: "success", text: t("search.replace.done", counts(replacedMatches, replacedFiles)) });
        // A file open in a tab takes the new contents as any file changed on disk does.
        void recheckDisk();
      } else {
        toast.show({ kind: "info", text: t("search.replace.none") });
      }
      return skipped;
    },
    [adapter.workspace, readyFolder, recheckDisk, reportPendingEdits, searchFileChanged, toast],
  );

  const saveAllDocuments = useCallback(async () => {
    reportPendingEdits();
    for (const doc of documentsRef.current.documents) {
      // One at a time, stopping at the first failure, which saveDocument has already reported.
      // oxlint-disable-next-line eslint/no-await-in-loop -- a failed save should not be followed by more
      if (doc.isDirty && !(await saveDocument(doc.key))) {
        return;
      }
    }
  }, [reportPendingEdits, saveDocument]);

  const closeAllDocuments = useCallback(
    () => closeDocuments(documentsRef.current.documents.map((doc) => doc.key)),
    [closeDocuments],
  );

  const activateNeighborTab = useCallback((step: 1 | -1) => {
    const { documents, activeKey } = documentsRef.current;
    const index = documents.findIndex((doc) => doc.key === activeKey);
    const next = documents[(index + step + documents.length) % documents.length];
    if (next) {
      dispatchDocuments({ type: "activate", key: next.key });
    }
  }, []);

  const moveActiveTab = useCallback((step: 1 | -1) => {
    const { documents, activeKey } = documentsRef.current;
    const index = documents.findIndex((doc) => doc.key === activeKey);
    if (activeKey !== null && index >= 0) {
      dispatchDocuments({ type: "reorder", key: activeKey, toIndex: index + step });
    }
  }, []);

  const requestNewEntry = useCallback((kind: NewEntryRequest["kind"]) => {
    // The name is typed in the explorer, so it comes back from behind Settings or Search, as `showExplorer` does.
    setSettingsSection(null);
    setIsSidebarOpen(true);
    setIsSearchShown(false);
    setNewEntryRequest((previous) => ({ kind, serial: (previous?.serial ?? 0) + 1 }));
  }, []);

  const copyText = useCallback(
    async (text: string): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (err) {
        console.error("Failed to copy to the clipboard:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.copy"), err) });
        return false;
      }
    },
    [toast],
  );

  // The desktop copies the full path on disk; the web has none, so it copies the path within the folder.
  // Copy Path and Reveal exist only where the host has them: the web has no full path to copy and
  // can't open the file manager, so they are left out there rather than shown disabled.
  const copyFullPath = useMemo(
    () =>
      adapter.platform === "native"
        ? (entry: FolderEntryRef): Promise<boolean> => {
            const folder = readyFolder(entry.folderId);
            return folder ? copyText(joinAbsolutePath(folder.rootPath, entry.path)) : Promise.resolve(false);
          }
        : undefined,
    [adapter.platform, copyText, readyFolder],
  );

  // A link opens in a new tab in the browser; the desktop app has to ask the system to open it.
  const openLink = useMemo(() => {
    const { openUrl } = adapter;
    if (!openUrl) {
      return undefined;
    }
    return async (url: string) => {
      try {
        await openUrl(url);
      } catch (err) {
        console.error("Failed to open the link:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.openLink"), err) });
      }
    };
  }, [adapter, toast]);

  /**
   * Opens a link in the note on screen: a web address through the host, or in a new browser tab
   * where the host opens none itself; a file in the workspace in a tab, at the heading its fragment
   * names. A link to the note's own heading is the editor's to follow.
   */
  const openNoteLink = useCallback(
    async (href: string) => {
      const doc = activeDocument;
      if (!doc) {
        return;
      }
      const target = resolveLinkTarget(href, doc.path);
      if (target.kind === "url") {
        if (openLink) {
          await openLink(href);
        } else {
          window.open(href, "_blank", "noopener,noreferrer");
        }
      } else if (target.kind === "file") {
        if (!(await handleSelectFile({ folderId: doc.folderId, path: target.path }))) {
          return;
        }
        if (target.fragment) {
          setPendingHeading({ key: documentKey(doc.folderId, target.path), fragment: target.fragment });
        }
      }
    },
    [activeDocument, handleSelectFile, openLink],
  );

  const revealEntry = useMemo(() => {
    const { reveal } = adapter.workspace;
    if (!reveal) {
      return undefined;
    }
    return async (entry: FolderEntryRef) => {
      const folder = readyFolder(entry.folderId);
      if (!folder) {
        return;
      }
      try {
        await reveal(folder, entry.path);
      } catch (err) {
        console.error("Failed to reveal the entry:", err);
        const name = `"${entry.path === "" ? folder.name : entry.path.split("/").at(-1)}"`;
        toast.show({ kind: "error", text: failureText(t("failures.operations.reveal", { name }), err) });
      }
    };
  }, [adapter.workspace, readyFolder, toast]);

  const runEditing = useCallback(
    async (action: EditingAction) => {
      if (!(await runEditingAction(action))) {
        // Reading the clipboard needs a permission the keyboard shortcut does not.
        toast.show({ kind: "info", text: t("app.pasteHint") });
      }
    },
    [toast],
  );

  /** Runs a Format command in the focused rich text editor, or else in the one on screen. */
  const runFormat = useCallback((id: (typeof FORMAT_ACTIONS)[number]) => {
    const editor =
      findRichTextEditor(document.activeElement) ??
      findRichTextEditor(document.querySelector("main .markdown-editor .ProseMirror"));
    editor?.runFormat(id);
  }, []);

  /** Runs a CodeMirror selection command in the focused raw editor, or else in the one on screen. */
  const runSelection = useCallback((command: (view: EditorView) => boolean) => {
    const view =
      findCodeMirrorView(document.activeElement) ?? findCodeMirrorView(document.querySelector("main .cm-editor"));
    if (view) {
      command(view);
      view.focus();
    }
  }, []);

  const loadImage = useCallback(
    async (src: string): Promise<string | Blob | null> => {
      const folder = activeDocument ? readyFolder(activeDocument.folderId) : null;
      if (!activeDocument || !folder) {
        return null;
      }
      const source = resolveImageSource(src, activeDocument.path);
      if (source.kind === "url") {
        return source.url;
      }
      if (source.kind === "none") {
        return null;
      }
      const { bytes } = await adapter.workspace.readFile(folder, source.path);
      return new Blob([bytes], { type: imageMimeType(source.path) });
    },
    [activeDocument, adapter.workspace, readyFolder],
  );

  // An image pasted or dropped into the note in view is saved beside it at once; see `savePastedImage`.
  const addImage = useCallback(
    async (file: File): Promise<string | null> => {
      if (!activeDocument) {
        return null;
      }
      const folder = readyFolder(activeDocument.folderId);
      const name = file.name || t("markdown.image");
      const note = activeDocument.path.split("/").pop() ?? activeDocument.path;
      try {
        const result = await savePastedImage(adapter.workspace, {
          folder,
          notePath: activeDocument.path,
          isOnDisk: activeDocument.externalChange !== "deleted",
          isReadOnly: activeDocument.isReadOnly,
          file,
          maxBytes: settingsInForce.files.maxOpenSizeMb * BYTES_PER_MB,
        });
        switch (result.kind) {
          case "saved":
            if (folder && isStillOpen(folder)) {
              searchFileChanged(folder, result.path);
              void refreshTree(folder);
            }
            return result.src;
          case "not-image":
            toast.show({ kind: "error", text: t("app.images.notImage", { name }) });
            return null;
          case "too-large":
            toast.show({
              kind: "error",
              text: t("app.images.tooLarge", { name, limit: settingsInForce.files.maxOpenSizeMb }),
            });
            return null;
          case "read-only":
            toast.show({ kind: "error", text: t("app.images.readOnly", { note }) });
            return null;
          case "fallback":
            toast.show({ kind: "error", text: t("app.images.fallback") });
            return null;
          case "not-on-disk":
            toast.show({ kind: "error", text: t("app.images.notOnDisk", { note }) });
            return null;
        }
      } catch (err) {
        console.error("Failed to add an image:", err);
        toast.show({ kind: "error", text: failureText(t("failures.operations.addImage", { name }), err) });
        return null;
      }
    },
    [
      activeDocument,
      adapter.workspace,
      isStillOpen,
      readyFolder,
      refreshTree,
      searchFileChanged,
      settingsInForce.files.maxOpenSizeMb,
      toast,
    ],
  );

  /** The document the frame shows, for the commands that act on it: none while Settings covers it. */
  const documentInView = settingsSection === null ? activeDocument : null;
  const activeViewer = documentInView ? getViewer(documentInView.extension) : null;
  const canToggleView = activeViewer !== null && activeViewer.hasRaw && activeViewer.enriched !== undefined;
  const isRawShown =
    documentInView !== null && (documentInView.viewMode !== "enriched" || activeViewer?.enriched === undefined);
  const isTableShown = documentInView !== null && !isRawShown && activeViewer?.enriched === "csv-table";
  const isRichTextShown = !isRawShown && activeViewer?.enriched === "markdown";
  const isSettingsShown = settingsSection !== null;
  // From `md` up Settings takes the explorer's place, so the two never show as two screens at once;
  // closing Settings brings the explorer back as it was. Below `md` the drawer opens over Settings.
  const isExplorerShown = isSidebarOpen && !(isDesktop && isSettingsShown);
  const canToggleExplorer = !(isDesktop && isSettingsShown);
  /** The document the status bar describes: none while Settings covers the frame. */
  const statusDocument = documentInView?.isPending ? null : documentInView;
  const isStatusBarShown = statusDocument !== null && isStatusBarOpen;
  const showExplorer = useCallback(() => {
    setSettingsSection(null);
    setIsSidebarOpen(true);
    setIsSearchShown(false);
  }, []);
  const clearSearchFocus = useCallback(() => setSearchFocus(null), []);
  /**
   * Shows the Search view with focus in its field, searching `text` when it is given, or with `in:`
   * set to `folder`, as an `in:` value names it.
   */
  const showSearch = useCallback((text: string | null = null, folder?: string, isReplace?: boolean) => {
    setSettingsSection(null);
    setIsSidebarOpen(true);
    setIsSearchShown(true);
    setSearchFocus((previous) => ({ serial: (previous?.serial ?? 0) + 1, text, folder, isReplace }));
  }, []);
  useEffect(() => {
    // Below md the explorer drawer covers the frame, so it steps aside for Settings, however it opened.
    if (isSettingsShown && !isDesktopViewport()) {
      setIsSidebarOpen(false);
    }
  }, [isSettingsShown]);
  /** Opens Settings at the open workspace's page, or at Appearance with none open. */
  const openSettings = useCallback(() => {
    const open = workspaceRef.current;
    if (open) {
      showManaged(open.id);
    } else {
      setSettingsSection("appearance");
    }
  }, [showManaged]);
  const toggleSettings = useCallback(() => {
    if (settingsSection === null) {
      openSettings();
    } else {
      setSettingsSection(null);
    }
  }, [openSettings, settingsSection]);
  /** Opens the open workspace's page in Settings. */
  const openWorkspaceSettings = useCallback(() => {
    const open = workspaceRef.current;
    if (open) {
      showManaged(open.id);
    }
  }, [showManaged]);

  useEffect(() => {
    saveSettingsPage(settingsSection === null ? null : { section: settingsSection, workspaceId: managedId });
  }, [managedId, settingsSection]);

  // A page for a workspace that isn't open is read as it shows, and dropped as Settings leaves the workspaces' pages.
  useEffect(() => {
    if (settingsSection !== "workspaces") {
      managedLoadRef.current = null;
      setManaged(null);
      return;
    }
    if (managedId === null || workspace?.id === managedId) {
      // The open workspace's page shows it live, so a read still under way for another page is moot.
      managedLoadRef.current = null;
    } else if (managed?.workspace.id !== managedId) {
      void loadManaged(managedId);
    }
  }, [loadManaged, managed?.workspace.id, managedId, settingsSection, workspace?.id]);

  const editorSettings = settingsInForce.editor;
  // The gear menu, Alt+Z, and the command palette change each switch where it is in force.
  const changeEditorSettings = useCallback(
    (changes: Partial<EditorSettings>) => {
      const { workspace: own, vista } = splitEditorChanges(workspaceRef.current?.settings, changes);
      if (own) {
        handleChangeWorkspaceDetails({ settings: own });
      }
      if (Object.keys(vista).length > 0) {
        updateSettings({ editor: vista });
      }
    },
    [handleChangeWorkspaceDetails, updateSettings],
  );

  const hasReadyFolder = workspace?.folders.some((entry) => entry.status === "ready") ?? false;
  // The browser keeps some keys for itself, so a few defaults differ by host.
  const isNative = adapter.platform === "native";
  const defaultCommands = useMemo<Command[]>(
    () => [
      {
        id: "file.openFolder",
        category: "Workspace",
        label: t("commands.file.openFolder"),
        shortcuts: ["Mod+O"],
        // While a workspace is loading, a folder opened meanwhile could be replaced when that finishes,
        // and a cancelled pick would end the loading early, letting the switcher choose one too.
        isEnabled: !isPromptingForUnsavedChanges && !isLoading,
        run: handleOpenFolder,
      },
      {
        id: "workspace.new",
        category: "Workspace",
        label: t("commands.workspace.new"),
        isEnabled: !isPromptingForUnsavedChanges,
        run: handleNewWorkspace,
      },
      {
        id: "file.addFolder",
        category: "Workspace",
        label: t("commands.file.addFolder"),
        isEnabled: !isPromptingForUnsavedChanges && workspace !== null,
        run: () => handleAddFolder(),
      },
      {
        id: "workspace.settings",
        category: "Workspace",
        label: t("commands.workspace.settings"),
        isEnabled: !isPromptingForUnsavedChanges && workspace !== null,
        run: openWorkspaceSettings,
      },
      {
        id: "workspace.close",
        category: "Workspace",
        label: t("commands.workspace.close"),
        isEnabled: !isPromptingForUnsavedChanges && workspace !== null,
        run: handleCloseWorkspace,
      },
      {
        id: "file.newFile",
        category: "File",
        label: t("commands.file.newFile"),
        // Browsers keep Ctrl+N for a new window, and Alt+N is Option+N on a Mac, which types the
        // tilde of ñ and ã, so the web host has no default.
        ...(isNative ? { shortcuts: ["Mod+N"] } : {}),
        isEnabled: !isPromptingForUnsavedChanges && hasReadyFolder,
        run: () => requestNewEntry("file"),
      },
      {
        id: "file.newFolder",
        category: "File",
        label: t("commands.file.newFolder"),
        isEnabled: !isPromptingForUnsavedChanges && hasReadyFolder,
        run: () => requestNewEntry("directory"),
      },
      {
        id: "file.save",
        category: "File",
        label: t("commands.file.save"),
        shortcuts: ["Mod+S"],
        // A second prompt over a pending one would leave the first flow waiting forever.
        isEnabled: !isPromptingForUnsavedChanges && (activeDocument?.isDirty ?? false),
        run: saveActiveDocument,
      },
      {
        id: "file.saveAll",
        category: "File",
        label: t("commands.file.saveAll"),
        isEnabled: !isPromptingForUnsavedChanges && hasDirtyDocuments,
        run: saveAllDocuments,
      },
      ...(copyFullPath
        ? ([
            {
              id: "file.copyPath",
              category: "File",
              label: t("commands.file.copyPath"),
              isEnabled: documentInView !== null,
              run: () => {
                if (activeDocument) {
                  copyFullPath(activeDocument);
                }
              },
            },
          ] satisfies Command[])
        : []),
      {
        id: "file.copyRelativePath",
        category: "File",
        label: t("commands.file.copyRelativePath"),
        isEnabled: documentInView !== null,
        run: () => {
          if (activeDocument) {
            void copyText(activeDocument.path);
          }
        },
      },
      ...(revealEntry
        ? ([
            {
              id: "file.reveal",
              category: "File",
              label: t("commands.file.reveal"),
              isEnabled: documentInView !== null,
              run: () => {
                if (activeDocument) {
                  void revealEntry(activeDocument);
                }
              },
            },
          ] satisfies Command[])
        : []),
      {
        id: "file.settings",
        category: "Settings",
        label: t("commands.file.settings"),
        shortcuts: ["Mod+,"],
        isEnabled: !isPromptingForUnsavedChanges,
        run: openSettings,
      },
      {
        id: "tabs.close",
        category: "Tabs",
        label: t("commands.tabs.close"),
        // Browsers reserve Ctrl+W for closing their own tab, so the web host uses Alt+W.
        shortcuts: [isNative ? "Mod+W" : "Alt+W"],
        isEnabled: !isPromptingForUnsavedChanges && documentInView !== null,
        run: closeActiveDocument,
      },
      {
        id: "tabs.closeAll",
        category: "Tabs",
        label: t("commands.tabs.closeAll"),
        shortcuts: [isNative ? "Mod+Shift+W" : "Alt+Shift+W"],
        isEnabled: !isPromptingForUnsavedChanges && documentInView !== null,
        run: closeAllDocuments,
      },
      // The editors handle these keys themselves, so the menus only show them.
      {
        id: "edit.undo",
        category: "Edit",
        label: t("commands.edit.undo"),
        shortcutHint: "Mod+Z",
        run: () => runEditing("undo"),
      },
      {
        id: "edit.redo",
        category: "Edit",
        label: t("commands.edit.redo"),
        shortcutHint: "Mod+Y",
        run: () => runEditing("redo"),
      },
      {
        id: "edit.cut",
        category: "Edit",
        label: t("commands.edit.cut"),
        shortcutHint: "Mod+X",
        run: () => runEditing("cut"),
      },
      {
        id: "edit.copy",
        category: "Edit",
        label: t("commands.edit.copy"),
        shortcutHint: "Mod+C",
        run: () => runEditing("copy"),
      },
      {
        id: "edit.paste",
        category: "Edit",
        label: t("commands.edit.paste"),
        shortcutHint: "Mod+V",
        run: () => runEditing("paste"),
      },
      {
        id: "find.find",
        category: "Edit",
        label: t("commands.find.find"),
        shortcuts: ["Mod+F"],
        isEnabled: !isPromptingForUnsavedChanges && documentInView !== null,
        run: () => openFind("find"),
      },
      {
        id: "find.replace",
        category: "Edit",
        label: t("commands.find.replace"),
        shortcuts: ["Mod+H"],
        isEnabled: !isPromptingForUnsavedChanges && documentInView !== null,
        run: () => openFind("replace"),
      },
      {
        id: "find.inFiles",
        category: "Edit",
        label: t("commands.find.inFiles"),
        shortcuts: ["Mod+Shift+F"],
        isEnabled: !isPromptingForUnsavedChanges && workspace !== null,
        run: () => showSearch(selectedLine()),
      },
      {
        id: "find.replaceInFiles",
        category: "Edit",
        label: t("commands.find.replaceInFiles"),
        shortcuts: ["Mod+Shift+H"],
        isEnabled: !isPromptingForUnsavedChanges && workspace !== null,
        run: () => showSearch(selectedLine(), undefined, true),
      },
      {
        id: "selection.all",
        category: "Selection",
        label: t("commands.selection.all"),
        shortcutHint: "Mod+A",
        run: () => runEditing("selectAll"),
      },
      // These need the raw editor's multiple selections, which the rendered views do not have.
      {
        id: "selection.line",
        category: "Selection",
        label: t("commands.selection.line"),
        shortcutHint: "Alt+L",
        isEnabled: isRawShown,
        run: () => runSelection(selectLine),
      },
      {
        id: "selection.nextOccurrence",
        category: "Selection",
        label: t("commands.selection.nextOccurrence"),
        shortcutHint: "Mod+D",
        isEnabled: isRawShown,
        run: () => runSelection(selectNextOccurrence),
      },
      {
        id: "selection.allOccurrences",
        category: "Selection",
        label: t("commands.selection.allOccurrences"),
        shortcutHint: "Mod+Shift+L",
        isEnabled: isRawShown,
        run: () => runSelection(selectSelectionMatches),
      },
      {
        id: "selection.cursorAbove",
        category: "Selection",
        label: t("commands.selection.cursorAbove"),
        shortcutHint: "Mod+Alt+Up",
        isEnabled: isRawShown,
        run: () => runSelection(addCursorAbove),
      },
      {
        id: "selection.cursorBelow",
        category: "Selection",
        label: t("commands.selection.cursorBelow"),
        shortcutHint: "Mod+Alt+Down",
        isEnabled: isRawShown,
        run: () => runSelection(addCursorBelow),
      },
      {
        id: "palette.commands",
        category: "View",
        label: t("commands.palette.commands"),
        shortcuts: ["Mod+Shift+P"],
        isEnabled: !isPromptingForUnsavedChanges,
        run: () => setGoToQuery(COMMAND_QUERY_PREFIX),
      },
      {
        id: "view.explorer",
        category: "View",
        label: t("commands.view.explorer"),
        // Not Ctrl+B, which is Bold in the rendered Markdown editor.
        shortcuts: ["Mod+Shift+E"],
        isChecked: isExplorerShown,
        isEnabled: canToggleExplorer,
        run: () => setIsSidebarOpen((previous) => !previous),
      },
      {
        id: "view.statusBar",
        category: "View",
        label: t("commands.view.statusBar"),
        isChecked: isStatusBarShown,
        isEnabled: statusDocument !== null,
        run: () => setIsStatusBarOpen((previous) => !previous),
      },
      {
        id: "view.rawText",
        category: "View",
        label: t("commands.view.rawText"),
        shortcuts: ["Mod+/"],
        isChecked: isRawShown,
        isEnabled: canToggleView,
        run: () => handleViewModeChange(isRawShown ? "enriched" : "raw"),
      },
      {
        id: "view.wordWrap",
        category: "View",
        label: t("commands.view.wordWrap"),
        shortcuts: ["Alt+Z"],
        isChecked: editorSettings.wordWrap,
        run: () => changeEditorSettings({ wordWrap: !editorSettings.wordWrap }),
      },
      {
        id: "view.lineNumbers",
        category: "View",
        label: t("commands.view.lineNumbers"),
        isChecked: editorSettings.lineNumbers,
        run: () => changeEditorSettings({ lineNumbers: !editorSettings.lineNumbers }),
      },
      {
        id: "view.minimap",
        category: "View",
        label: t("commands.view.minimap"),
        isChecked: editorSettings.minimap,
        run: () => changeEditorSettings({ minimap: !editorSettings.minimap }),
      },
      {
        id: "view.vim",
        category: "View",
        label: t("commands.view.vim"),
        isChecked: editorSettings.vim,
        run: () => changeEditorSettings({ vim: !editorSettings.vim }),
      },
      {
        id: "goto.file",
        category: "Go",
        label: t("commands.goto.file"),
        shortcuts: ["Mod+P"],
        isEnabled: !isPromptingForUnsavedChanges && workspace !== null,
        run: () => setGoToQuery(""),
      },
      {
        id: "goto.line",
        category: "Go",
        label: t("commands.goto.line"),
        shortcuts: ["Mod+G"],
        isEnabled: !isPromptingForUnsavedChanges && documentInView !== null,
        run: () => setGoToQuery(":"),
      },
      {
        id: "tabs.next",
        category: "Tabs",
        label: t("commands.tabs.next"),
        // Browsers keep Ctrl+Tab and Ctrl+PageDown for their own tabs.
        shortcuts: isNative ? ["Mod+Tab", "Mod+PageDown"] : ["Alt+PageDown"],
        isEnabled: !isPromptingForUnsavedChanges && documentsState.documents.length > 1,
        run: () => activateNeighborTab(1),
      },
      {
        id: "tabs.previous",
        category: "Tabs",
        label: t("commands.tabs.previous"),
        shortcuts: isNative ? ["Mod+Shift+Tab", "Mod+PageUp"] : ["Alt+PageUp"],
        isEnabled: !isPromptingForUnsavedChanges && documentsState.documents.length > 1,
        run: () => activateNeighborTab(-1),
      },
      {
        id: "tabs.moveLeft",
        category: "Tabs",
        label: t("commands.tabs.moveLeft"),
        // The browser moves its own tabs with these, so the web host has no default.
        ...(isNative ? { shortcuts: ["Mod+Shift+PageUp"] } : {}),
        isEnabled: !isPromptingForUnsavedChanges && documentsState.documents.length > 1,
        run: () => moveActiveTab(-1),
      },
      {
        id: "tabs.moveRight",
        category: "Tabs",
        label: t("commands.tabs.moveRight"),
        ...(isNative ? { shortcuts: ["Mod+Shift+PageDown"] } : {}),
        isEnabled: !isPromptingForUnsavedChanges && documentsState.documents.length > 1,
        run: () => moveActiveTab(1),
      },
      {
        id: "help.shortcuts",
        category: "Settings",
        label: t("commands.help.shortcuts"),
        run: () => setSettingsSection("shortcuts"),
      },
      {
        id: "help.about",
        category: "Settings",
        label: t("commands.help.about"),
        run: () => setSettingsSection("about"),
      },
      ...TABLE_ACTIONS.map((action) => ({
        id: `table.${action}`,
        category: "Table" as const,
        label: t(`commands.table.${action}`),
        isEnabled: isTableShown,
        run: () => void runTableAction(action),
      })),
    ],
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- every label's t() reads the language, which the rule can't see
    [
      locale,
      activateNeighborTab,
      moveActiveTab,
      activeDocument,
      documentInView,
      openSettings,
      isNative,
      canToggleView,
      changeEditorSettings,
      closeActiveDocument,
      closeAllDocuments,
      copyFullPath,
      copyText,
      documentsState.documents.length,
      editorSettings,
      handleAddFolder,
      handleCloseWorkspace,
      handleNewWorkspace,
      handleOpenFolder,
      openWorkspaceSettings,
      hasReadyFolder,
      handleViewModeChange,
      hasDirtyDocuments,
      isLoading,
      isPromptingForUnsavedChanges,
      isRawShown,
      isTableShown,
      isExplorerShown,
      canToggleExplorer,
      isStatusBarShown,
      statusDocument,
      openFind,
      requestNewEntry,
      revealEntry,
      runEditing,
      runSelection,
      saveActiveDocument,
      saveAllDocuments,
      showSearch,
      workspace,
    ],
  );
  // The rich text view's menus and format bar, whose keys the editor binds itself, as for Undo.
  const formatCommands = useMemo<Command[]>(
    () =>
      FORMAT_ACTIONS.map((id) => ({
        id: `format.${id}`,
        category: "Format",
        label: t(FORMAT_LABELS[id]),
        shortcutHint: FORMAT_KEYS[id],
        isEnabled: isRichTextShown,
        run: () => runFormat(id),
      })),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- every label's t() reads the language, which the rule can't see
    [locale, isRichTextShown, runFormat],
  );
  const commands = useMemo(
    () => resolveShortcuts([...defaultCommands, ...formatCommands], settings.shortcuts, adapter.platform),
    [adapter.platform, defaultCommands, formatCommands, settings.shortcuts],
  );
  const tableClipboardMenuItems = useMemo(() => commandMenuEntries(TABLE_CLIPBOARD_MENU, commands), [commands]);
  const editorMenuItems = useMemo(
    () => commandMenuEntries(isRawShown ? RAW_EDITOR_MENU : EDITOR_MENU, commands),
    [commands, isRawShown],
  );
  useCommandShortcuts(commands, reportPendingEdits);
  // Every command, named with its category, except the one that opens this list.
  const paletteCommands = useMemo<PaletteCommand[]>(
    () =>
      sortByCategory(commands)
        .filter((command) => command.id !== "palette.commands")
        .map((command) => ({
          command,
          title: t("commands.paletteTitle", { category: categoryLabel(command.category), label: command.label }),
        })),
    [commands],
  );
  const handleRunPaletteCommand = useCallback((command: Command) => {
    // Closing the picker first returns focus to where it was, so editing commands act there.
    flushSync(() => setGoToQuery(null));
    void runCommand(command);
  }, []);
  // The title bar's field always opens on files, whatever is open, so it never changes meaning.
  const openGoToFile = useCallback(() => setGoToQuery(""), []);
  const dirtyKeys = useMemo(
    () => new Set(documentsState.documents.filter((doc) => doc.isDirty).map((doc) => doc.key)),
    [documentsState.documents],
  );
  const searchViewFolders = useMemo(
    () => searchableFolders.map(({ folder, name }) => ({ id: folder.id, name })),
    [searchableFolders],
  );
  // The reachable folders and their subfolders, as `in:` names them, for the Filters panel.
  const searchFolderPaths = useMemo(
    () =>
      (workspace?.folders ?? []).flatMap((entry) =>
        entry.folder ? [entry.name, ...listDirectoryPaths(entry.tree).map((path) => `${entry.name}/${path}`)] : [],
      ),
    [workspace],
  );
  const explorerFolders = useMemo<ExplorerFolder[]>(
    () => describeExplorerFolders(workspace?.folders ?? [], adapter.platform === "native"),
    [adapter.platform, workspace],
  );
  const reservedShortcuts = useMemo(() => commands.flatMap((command) => command.shortcuts ?? []), [commands]);
  const handleCursorChange = useCallback((key: string, position: CursorInfo) => {
    setCursor((previous) =>
      previous?.key === key &&
      previous.position.line === position.line &&
      previous.position.column === position.column &&
      previous.position.selectionLength === position.selectionLength
        ? previous
        : { key, position },
    );
  }, []);
  const handleVimModeChange = useCallback((key: string, mode: string | null) => {
    setVimMode({ key, mode });
  }, []);
  const handleJumpApplied = useCallback(() => setPendingJump(null), []);
  const handleHeadingApplied = useCallback(() => setPendingHeading(null), []);
  const activeCursor = isRawShown && cursor?.key === documentInView.key ? cursor.position : null;
  const activeVimMode = isRawShown && vimMode?.key === documentInView.key ? vimMode.mode : null;
  // A workspace's page needs a workspace: with none to show, as after reading it failed, Appearance shows.
  const shownSettingsSection = settingsSection === "workspaces" && managedId === null ? "appearance" : settingsSection;
  // The workspace whose page Settings shows, as the open one or as read for its page.
  let pageTarget: ManagedPage | null = null;
  if (managedId !== null && workspace?.id === managedId) {
    pageTarget = { workspace, lock: lockOf(workspace) };
  } else if (managedId !== null && managed?.workspace.id === managedId) {
    pageTarget = managed;
  }
  const windowControls = adapter.window?.controls;
  const handleWindowDrag = useWindowDrag(windowControls);

  return (
    <div
      data-platform={adapter.platform}
      // Positioned so its clip also holds absolutely positioned parts, such as a visually hidden
      // label in a bar sliding out past the window's edge, which would otherwise make the page scroll.
      className="bg-chrome text-text relative flex h-screen w-screen flex-col overflow-hidden"
    >
      {/* The title bar stays with no workspace open, holding the switcher, so another workspace is
          one click away and a window the app draws the frame of has a row for its buttons and for
          moving it. The rail and explorer belong to a workspace: with none open there is nothing
          for them to show, so they are not there, and opening one brings them in beside the frame. */}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- moving the window is a pointer gesture, as on a system title bar; the keyboard moves it with the system's own shortcuts */}
      <div onMouseDown={handleWindowDrag} className="relative z-50 flex flex-none select-none">
        <div className="flex min-w-0 flex-1 flex-col">
          <TitleBar
            isSidebarOpen={isSidebarOpen}
            hasWorkspace={workspace !== null}
            onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
            onGoToFile={openGoToFile}
            switcher={
              <WorkspaceSwitcher
                current={currentWorkspace}
                recents={recents}
                // Typing finds every workspace, the most recently opened first and those never opened
                // last, by name.
                workspaces={workspaceStore
                  .allWorkspaces()
                  .toSorted((a, b) => b.lastOpenedAt - a.lastOpenedAt)
                  .map(({ id, name, icon, color }) => ({ id, name, icon, color, folders: null }))}
                onSwitch={(workspaceId) => void handleOpenWorkspace(workspaceId)}
                onOpenFolder={() => void handleOpenFolder()}
                onOpenSettings={showManaged}
                onClose={() => void handleCloseWorkspace()}
                onRemoveFromRecent={handleRemoveFromRecent}
                // A workspace opened while the last one is restored could be replaced when that finishes.
                isDisabled={isLoading}
              />
            }
            goToFileShortcut={commandShortcut(commands, "goto.file")}
            notice={updateNotice}
            panels={[
              {
                label: t("app.panels.toggleExplorer"),
                icon: isExplorerShown ? (
                  <i className="ic-panel-left" aria-hidden="true" />
                ) : (
                  <i className="ic-panel-left-dashed" aria-hidden="true" />
                ),
                isShown: isExplorerShown,
                isEnabled: workspace !== null && canToggleExplorer,
                onToggle: () => setIsSidebarOpen((previous) => !previous),
              },
              {
                label: t("app.panels.toggleStatusBar"),
                icon: isStatusBarShown ? (
                  <i className="ic-panel-bottom" aria-hidden="true" />
                ) : (
                  <i className="ic-panel-bottom-dashed" aria-hidden="true" />
                ),
                isShown: isStatusBarShown,
                isEnabled: statusDocument !== null,
                onToggle: () => setIsStatusBarOpen((previous) => !previous),
              },
            ]}
          />
        </div>
        {windowControls && <WindowButtons controls={windowControls} />}
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <AnimatePresence initial={false}>
          {workspace && (
            <ShellReveal key="rail" axis="width">
              <ActivityRail
                isExplorerCurrent={!isSettingsShown && !isSearchShown}
                onShowExplorer={showExplorer}
                isSearchCurrent={!isSettingsShown && isSearchShown}
                onShowSearch={() => showSearch()}
                isSettingsOpen={settingsSection !== null}
                onToggleSettings={toggleSettings}
                desktopDownload={desktopDownload}
              />
            </ShellReveal>
          )}
          {workspace && (
            <ShellReveal key="explorer" axis="width">
              <Sidebar
                activities={
                  <DrawerActivities
                    isExplorerCurrent={!isSearchShown}
                    onShowExplorer={showExplorer}
                    isSearchCurrent={isSearchShown}
                    onShowSearch={() => showSearch()}
                    isSettingsOpen={settingsSection !== null}
                    onToggleSettings={toggleSettings}
                    desktopDownload={desktopDownload}
                  />
                }
                folders={explorerFolders}
                activeEntry={
                  activeDocument ? { folderId: activeDocument.folderId, path: activeDocument.path } : undefined
                }
                dirtyKeys={dirtyKeys}
                expandedKeys={expandedKeys}
                onExpandedKeysChange={setExpandedKeys}
                onSelectFile={handleSelectFile}
                onAddFolder={() => void handleAddFolder()}
                isLoading={isLoading}
                isOpen={isExplorerShown}
                onClose={() => setIsSidebarOpen(false)}
                onCreateFile={handleCreateFile}
                onCreateDirectory={handleCreateDirectory}
                onRename={handleRename}
                onDelete={handleDelete}
                onCopyRelativePath={(entry) => void copyText(entry.path)}
                onCopyPath={copyFullPath}
                onReveal={revealEntry && ((entry) => void revealEntry(entry))}
                onRemoveFolder={
                  workspace && workspace.folders.length > 1
                    ? (folderId) => void handleRemoveFolder(folderId)
                    : undefined
                }
                onFindInFolder={(entry) => {
                  const name = workspace.folders.find((folder) => folder.id === entry.folderId)?.name;
                  if (name !== undefined) {
                    showSearch(null, entry.path === "" ? name : `${name}/${entry.path}`);
                  }
                }}
                onAllowAccess={(folderId) => void handleAllowAccess(folderId)}
                onLocate={(folderId) => void handleLocate(folderId)}
                newEntryRequest={newEntryRequest}
                isSearchShown={isSearchShown}
                width={settings.layout.explorerWidth}
                onWidthChange={(explorerWidth) => updateSettings({ layout: { explorerWidth } })}
                searchView={
                  <SearchView
                    search={workspaceSearch}
                    folders={searchViewFolders}
                    folderPaths={searchFolderPaths}
                    toggles={searchToggles}
                    onTogglesChange={setSearchToggles}
                    sort={searchSort}
                    onSortChange={setSearchSort}
                    canTellCreated={adapter.platform === "native"}
                    maxOpenSizeMb={settingsInForce.files.maxOpenSizeMb}
                    closedFolders={workspace.folders.length - searchableFolders.length}
                    focusRequest={searchFocus}
                    onFocusHandled={clearSearchFocus}
                    onOpen={(file, match) => void handleOpenSearchResult(file, match)}
                    onOpenFiles={(files) => void handleOpenSearchResults(files)}
                    canReplace={!workspace.folders.some((entry) => entry.folder?.accessMode === "fallback")}
                    onReplace={handleReplaceInFiles}
                  />
                }
              />
            </ShellReveal>
          )}
        </AnimatePresence>
        {/* The document frame, a rounded panel set into the chrome on wide screens and edge to edge on
            narrow ones, with the status bar beneath it, aligned to its edges. The chrome's margin
            closes up on each side where a panel meets the frame. */}
        <div
          className={`flex min-w-0 flex-1 flex-col transition-[padding] duration-300 ease-(--ease-move) motion-reduce:transition-none md:pr-2 ${
            // The rail's glyphs sit as far from the frame as from the window's edge, so the frame
            // needs no margin of its own beside the rail, with the explorer open or not.
            workspace ? "" : "md:pl-2"
          } ${isStatusBarShown ? "" : "md:pb-2"}`}
        >
          <div className="bg-frame md:border-line md:rounded-frame flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:border">
            {shownSettingsSection !== null && (
              <SettingsPage
                section={shownSettingsSection}
                onSectionChange={setSettingsSection}
                workspaces={managedWorkspaces}
                shownWorkspaceId={managedId}
                onSelectWorkspace={showManaged}
                onNewWorkspace={() => void handleNewWorkspace()}
                onClose={() => setSettingsSection(null)}
              >
                {shownSettingsSection === "workspaces" ? (
                  managedId !== null &&
                  pageTarget && (
                    <WorkspacePage
                      // A new name draft for each workspace, and once its details are read.
                      key={`${pageTarget.workspace.id}:${pageTarget.lock === "loading" ? "loading" : "read"}`}
                      workspace={{
                        id: pageTarget.workspace.id,
                        name: pageTarget.workspace.name,
                        icon: pageTarget.workspace.icon,
                        color: pageTarget.workspace.color,
                        folders: summarizeFolders(pageTarget.workspace.folders),
                      }}
                      isOpen={pageTarget.workspace.id === workspace?.id}
                      storage={pageTarget.workspace.storage}
                      canStoreInFolder={canStoreInFolder(pageTarget.workspace)}
                      lock={pageTarget.lock}
                      settings={pageTarget.workspace.settings}
                      vistaSettings={settings}
                      wordWrapShortcut={commandShortcut(commands, "view.wordWrap")}
                      onOpen={() => {
                        void (async () => {
                          if (await handleOpenWorkspace(managedId)) {
                            setSettingsSection(null);
                          }
                        })();
                      }}
                      onAllowAccess={() => void handlePageAllowAccess(managedId)}
                      onChange={(changes) => handleChangeWorkspaceDetails(changes, managedId)}
                      onAddFolder={() => void handleAddFolder(managedId)}
                      onRemoveFolder={(folderId) => void handleRemoveFolder(folderId, managedId)}
                      onChangeStorage={(storage) => void handleChangeStorage(storage, managedId)}
                      onDelete={() => void handleDeleteWorkspace(managedId)}
                    />
                  )
                ) : shownSettingsSection === "language" ? (
                  <LanguageSection />
                ) : shownSettingsSection === "editor" ? (
                  <EditorSection
                    settings={settings}
                    onChange={updateSettings}
                    wordWrapShortcut={commandShortcut(commands, "view.wordWrap")}
                  />
                ) : shownSettingsSection === "files" ? (
                  <FilesSection settings={settings} onChange={updateSettings} />
                ) : shownSettingsSection === "shortcuts" ? (
                  <ShortcutsSection
                    commands={commands}
                    platform={adapter.platform}
                    stored={settings.shortcuts}
                    onChange={(shortcuts) => updateSettings({ shortcuts })}
                  />
                ) : shownSettingsSection === "about" ? (
                  <AboutSection
                    platform={adapter.platform}
                    version={APP_VERSION}
                    locale={locale}
                    entry={changelogEntryFor(APP_VERSION, locale)}
                    onOpenLink={openLink}
                    onCheckForUpdates={adapter.updater ? () => checkForUpdates({ isRequested: true }) : undefined}
                    update={
                      foundUpdate
                        ? {
                            version: foundUpdate.version,
                            date: foundUpdate.date,
                            notes: notesFor(foundUpdate),
                            onInstall: () => void offerUpdate(foundUpdate),
                          }
                        : undefined
                    }
                    settings={settings}
                    onChange={updateSettings}
                  />
                ) : (
                  <AppearanceSection theme={theme} settings={settings} onChange={updateSettings} />
                )}
              </SettingsPage>
            )}
            {/* The tabs and editors stay mounted under Settings, so each editor keeps its state. */}
            <div
              hidden={shownSettingsSection !== null}
              className={shownSettingsSection === null ? "contents" : undefined}
            >
              <TabStrip
                documents={documentsState.documents}
                activeKey={documentsState.activeKey}
                onActivate={(key) => dispatchDocuments({ type: "activate", key })}
                onReorder={(key, toIndex) => dispatchDocuments({ type: "reorder", key, toIndex })}
                onClose={(key) => closeDocuments([key])}
                onCloseMany={(keys) => closeDocuments(keys)}
                onCopyRelativePath={(path) => void copyText(path)}
                onCopyPath={copyFullPath}
                onReveal={revealEntry && ((doc) => void revealEntry(doc))}
                locate={locateDocument}
                actions={
                  shownDocument && (
                    <DocumentActions
                      document={shownDocument}
                      onViewModeChange={handleViewModeChange}
                      isFindOpen={find !== null}
                      onFind={() => openFind("find")}
                      findShortcut={commandShortcut(commands, "find.find")}
                      editorSettings={editorSettings}
                      onEditorSettingsChange={changeEditorSettings}
                      onOpenEditorSettings={() => setSettingsSection("editor")}
                    />
                  )
                }
              />
              <EditorPane
                platform={adapter.platform}
                document={shownDocument}
                onContentChange={handleContentChange}
                onCursorChange={handleCursorChange}
                onVimModeChange={handleVimModeChange}
                rawEditorStates={rawEditorStatesRef.current}
                reservedShortcuts={reservedShortcuts}
                editorSettings={editorSettings}
                find={find}
                onFindClose={() => setFind(null)}
                pendingJump={pendingJump?.key === activeDocumentKey ? pendingJump.position : null}
                onJumpApplied={handleJumpApplied}
                onOpenLink={(href) => void openNoteLink(href)}
                pendingHeading={pendingHeading?.key === activeDocumentKey ? pendingHeading.fragment : null}
                onHeadingApplied={handleHeadingApplied}
                contextMenuItems={editorMenuItems}
                tableClipboardMenuItems={tableClipboardMenuItems}
                tableStore={tableStore}
                onTableStatusChange={setTableStatus}
                loadImage={loadImage}
                onAddImage={addImage}
                showFrontMatter={settingsInForce.files.frontMatter === "properties"}
                onEditRaw={() => handleViewModeChange("raw")}
                copyText={copyText}
                propertiesShownAsText={propertiesShownAsTextRef.current}
                tableSessions={tableSessionsRef.current}
                emptyState={
                  // Blank while a restored tab reads its file.
                  pendingActive ? null : (
                    <StartScreen
                      hasWorkspace={workspace !== null}
                      isLoading={isLoading}
                      entrance={hasOpenedWorkspace ? "opening" : "single-stroke"}
                      recents={recents}
                      onOpenFolder={() => void handleOpenFolder()}
                      onOpenSettings={openSettings}
                      settingsShortcut={commandShortcut(commands, "file.settings")}
                      onOpenRecent={(workspaceId) => void handleOpenWorkspace(workspaceId)}
                      onRemoveRecent={handleRemoveFromRecent}
                      hints={startHints(commands)}
                      desktopDownload={desktopDownload}
                    />
                  )
                }
              />
            </div>
          </div>
          <AnimatePresence initial={false}>
            {isStatusBarShown && statusDocument && (
              <ShellReveal key="status-bar" axis="height">
                <StatusBar
                  activeFile={statusDocument}
                  location={activeLocation}
                  copyPathLabel={
                    adapter.platform === "native" ? t("commands.file.copyPath") : t("commands.file.copyRelativePath")
                  }
                  onCopyPath={() => (copyFullPath ? copyFullPath(statusDocument) : copyText(statusDocument.path))}
                  onReveal={revealEntry ? () => void revealEntry(statusDocument) : undefined}
                  cursor={activeCursor}
                  vimMode={activeVimMode}
                  onGoToLine={() => setGoToQuery(":")}
                  table={isTableShown ? tableStatus : null}
                />
              </ShellReveal>
            )}
          </AnimatePresence>
        </div>
      </div>
      {goToQuery !== null && (
        <GoToDialog
          // The field takes its starting text once, so a shortcut for another mode pressed while
          // the picker is open starts it over in that mode.
          key={goToQuery}
          files={goToFiles}
          commands={paletteCommands}
          initialQuery={goToQuery}
          hasCurrentFile={activeDocument !== null}
          onGo={(request) => void handleGoTo(request)}
          onRunCommand={handleRunPaletteCommand}
          onClose={() => setGoToQuery(null)}
        />
      )}
      {unsavedRequest && <UnsavedChangesDialog fileNames={unsavedRequest.fileNames} onChoose={handleUnsavedChoice} />}
    </div>
  );
}

/** Buffer contents, by document key, that the user saved or agreed to lose. */
type ApprovedEdits = ReadonlyMap<string, string>;

const NO_APPROVED_EDITS: ApprovedEdits = new Map();

/** The name shown for a remembered folder Vista can't find, in the language at the time it is shown. */
function unknownFolderName(): string {
  return t("app.workspace.unknownFolder");
}

/**
 * One file is named; several are listed by path, since names repeat across directories, and by
 * folder too when the workspace has several.
 */
function describeUnsavedDocuments(documents: readonly OpenDocument[], folders: readonly OpenFolder[]): string[] {
  if (documents.length === 1) {
    return documents.map((doc) => doc.name);
  }
  return documents.map((doc) => {
    const folder = folders.length > 1 ? folders.find((entry) => entry.id === doc.folderId) : undefined;
    return folder ? `${folder.name} / ${doc.path}` : doc.path;
  });
}

function describeUnreachableWorkspace(record: WorkspaceRecord, goneNames: readonly string[]): string {
  const [only] = goneNames;
  return only !== undefined && goneNames.length === 1 && record.folderIds.length === 1
    ? t("failures.reopenFolder", { name: only })
    : t("failures.reopenWorkspace", { workspace: record.name });
}

/**
 * The folders as the explorer shows them. Same-named folders get their parent location on desktop,
 * where there is one to show.
 */
function describeExplorerFolders(folders: readonly OpenFolder[], hasLocations: boolean): ExplorerFolder[] {
  return folders.map((entry, index) => {
    const { id, name, folder, status, tree } = entry;
    const isNameShared = folders.some((other) => other.id !== id && other.name === name);
    const location = hasLocations && isNameShared && folder ? parentLocation(folder.rootPath) : undefined;
    const canLocate = index > 0 && status === "unavailable" && entry.location !== undefined;
    return { id, name, status, tree, ...(location ? { location } : {}), ...(canLocate ? { canLocate } : {}) };
  });
}

function parentLocation(rootPath: string): string {
  const trimmed = rootPath.replace(/[\\/]+$/, "");
  const separatorIndex = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return separatorIndex > 0 ? trimmed.slice(0, separatorIndex) : trimmed.slice(0, separatorIndex + 1);
}

function describeLostEdits(dirtyDocuments: readonly OpenDocument[]): string {
  const [first] = dirtyDocuments;
  if (!first) {
    return "";
  }
  return dirtyDocuments.length === 1
    ? t("app.unsaved.lostOne", { name: first.name })
    : t("app.unsaved.lostMany", { count: dirtyDocuments.length });
}

function describeDeletedDocuments(documents: readonly OpenDocument[]): string {
  const [first] = documents;
  return documents.length === 1 && first
    ? t("app.files.deletedOne", { name: first.name })
    : t("app.files.deletedMany", { count: documents.length });
}

function describeExternalChanges(documents: readonly OpenDocument[]): string {
  const [first] = documents;
  return documents.length === 1 && first
    ? t("app.files.changedOne", { name: first.name })
    : t("app.files.changedMany", { count: documents.length });
}

// One decimal, rounded up, so a file just over the limit never reads as equal to it.
function formatMegabytes(bytes: number): string {
  return i18n.formatNumber(Math.ceil((bytes / BYTES_PER_MB) * 10) / 10, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/** Joins a workspace-relative path onto a native root path, with the separator the root uses. */
function joinAbsolutePath(rootPath: string, path: string): string {
  if (path === "") {
    return rootPath;
  }
  const separator = rootPath.includes("\\") ? "\\" : "/";
  return `${rootPath.replace(/[\\/]+$/, "")}${separator}${path.split("/").join(separator)}`;
}

/** Lists the paths of every file in a tree, for the go-to picker. */
function listFilePaths(nodes: readonly WorkspaceNode[]): string[] {
  return nodes.flatMap((node) => (node.kind === "file" ? [node.path] : listFilePaths(node.children ?? [])));
}

function listDirectoryPaths(nodes: readonly WorkspaceNode[]): string[] {
  return nodes.flatMap((node) => (node.kind === "file" ? [] : [node.path, ...listDirectoryPaths(node.children ?? [])]));
}

/**
 * Finds the node at a folder-relative path anywhere in a tree.
 *
 * @param nodes - Nodes to search, including their descendants.
 * @param path - Folder-relative path to find.
 * @returns The matching node, or undefined if no node has that path.
 */
function findTreeNode(nodes: WorkspaceNode[], path: string): WorkspaceNode | undefined {
  for (const node of nodes) {
    if (node.path === path) {
      return node;
    }
    const descendant = node.children ? findTreeNode(node.children, path) : undefined;
    if (descendant) {
      return descendant;
    }
  }
  return undefined;
}

/** The `documentKey`s of a session's expanded folders, for the folders of the workspace. */
function toExpandedKeys(opened: OpenWorkspace, session: Session): Set<string> {
  return new Set(
    opened.folders.flatMap((folder) => (session.expanded[folder.id] ?? []).map((path) => documentKey(folder.id, path))),
  );
}

/** The workspace's session as it is now: its tabs, the active one, and the expanded folders. */
function describeSession(
  workspace: OpenWorkspace,
  { documents, activeKey }: DocumentsState,
  expandedKeys: ReadonlySet<string>,
): Session {
  const expanded: Record<string, string[]> = {};
  for (const folder of workspace.folders) {
    const prefix = documentKey(folder.id, "");
    const paths = [...expandedKeys].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
    if (paths.length > 0) {
      expanded[folder.id] = paths;
    }
  }
  return {
    version: 1,
    tabs: documents.map(({ folderId, path, viewMode }) => ({ folderId, path, viewMode })),
    activeIndex: documents.findIndex((doc) => doc.key === activeKey),
    expanded,
  };
}

/**
 * Where the active tab is among the restored ones. When its file is gone, the next restored tab
 * after it is active, or else the closest one before it.
 */
function findRestoredActiveIndex(
  tabs: readonly RestoredTab[],
  kept: readonly RestoredTab[],
  active: RestoredTab | undefined,
): number {
  if (!active || kept.length === 0) {
    return -1;
  }
  const activeAt = tabs.indexOf(active);
  const after = kept.findIndex((tab) => tabs.indexOf(tab) >= activeAt);
  return after === -1 ? kept.length - 1 : after;
}

function describeGoneSessionFiles(gone: readonly RestoredTab[]): string {
  const [only] = gone;
  if (gone.length === 1 && only) {
    return t("app.session.goneFile", { name: only.path.split("/").pop() ?? only.path });
  }
  return t("app.session.goneFiles", { count: gone.length });
}

function summarizeFolders(folders: readonly OpenFolder[]): RecentWorkspace["folders"] {
  return folders.map(({ id, name, status }) => ({ id, name, status }));
}

function summarizeRestored(results: readonly (readonly [string, RestoreFolderResult])[]): RecentWorkspace["folders"] {
  return results.map(([id, result]): { id: string; name: string; status: FolderStatus } => {
    switch (result.status) {
      case "restored":
        return { id, name: result.folder.name, status: "ready" };
      case "needs-permission":
      case "unavailable":
        return { id, name: result.name, status: result.status };
      case "none":
        return { id, name: unknownFolderName(), status: "unavailable" };
    }
  });
}

function withLocations(record: WorkspaceRecord, folders: OpenFolder[]): OpenWorkspace {
  const { id, name, icon, color, storage } = record;
  const settings = record.settings ?? {};
  if (record.storage === "device") {
    return { id, name, icon, color, storage, folders, settings };
  }
  const locationOf = new Map(Object.entries(record.locations).map(([location, folderId]) => [folderId, location]));
  return {
    id,
    name,
    icon,
    color,
    storage,
    settings,
    folders: folders.map((entry, index) => ({
      ...entry,
      location: index === 0 ? HOME_FOLDER_LOCATION : (entry.location ?? locationOf.get(entry.id) ?? `../${entry.name}`),
    })),
  };
}

/** A workspace once its details are kept on the device, where its folders have no locations. */
function withoutLocations(workspace: OpenWorkspace): OpenWorkspace {
  return { ...workspace, storage: "device", folders: workspace.folders.map(({ location: _, ...entry }) => entry) };
}

/** A folder as a workspace's page lists it, without reading its tree. */
function toPageFolder(id: string, result: RestoreFolderResult): OpenFolder {
  switch (result.status) {
    case "restored":
      return { id, name: result.folder.name, folder: result.folder, status: "ready", tree: [] };
    case "needs-permission":
    case "unavailable":
      return { id, name: result.name, folder: null, status: result.status, tree: [] };
    case "none":
      return { id, name: unknownFolderName(), folder: null, status: "unavailable", tree: [] };
  }
}

/** Why the open workspace's details, kept in its home folder, can't be changed now; null when they can. */
function lockOf(workspace: OpenWorkspace): WorkspaceLock {
  const homeStatus = workspace.folders[0]?.status;
  if (workspace.storage !== "folder" || homeStatus === "ready") {
    return null;
  }
  return homeStatus === "needs-permission" ? "needs-permission" : "unavailable";
}

/** What a workspace's item in Settings says: open, waiting for permission, or none of its folders found. */
function managedStatusOf(folders: RecentWorkspace["folders"], isOpen: boolean): ManagedWorkspace["status"] {
  if (isOpen) {
    return "open";
  }
  if (folders?.some((folder) => folder.status === "needs-permission")) {
    return "needs-permission";
  }
  return folders && folders.length > 0 && folders.every((folder) => folder.status === "unavailable")
    ? "unavailable"
    : null;
}

function describeWorkspaceFile(workspace: OpenWorkspace) {
  return {
    name: workspace.name,
    icon: workspace.icon,
    color: workspace.color,
    folders: workspace.folders.map((entry, index) =>
      index === 0 ? HOME_FOLDER_LOCATION : (entry.location ?? `../${entry.name}`),
    ),
    settings: workspace.settings,
  };
}

// The file needs a home folder Vista can write to, and every folder remembered past this session.
function canStoreInFolder(workspace: OpenWorkspace | null): boolean {
  const home = workspace?.folders[0]?.folder;
  return Boolean(home) && !workspace?.folders.some((entry) => entry.folder?.accessMode === "fallback");
}

function describeFileWriteFailure(homeName: string, err: unknown): string {
  return failureText(t("failures.operations.storeDetails", { path: `${homeName}/${WORKSPACE_FILE_DIRECTORY}` }), err);
}

const FAILURE_REASONS = {
  "permission-denied": "failures.reasons.permissionDenied",
  "not-found": "failures.reasons.notFound",
  "already-exists": "failures.reasons.alreadyExists",
  unsupported: "failures.reasons.unsupported",
  conflict: "failures.reasons.conflict",
  unknown: "failures.reasons.unknown",
} as const satisfies Record<WorkspaceErrorKind, string>;

/**
 * A failure message, as `docs/specs/errors.md` describes it: what failed, then why and what to do next for
 * the failure's kind. The platform's own text is never part of it.
 *
 * @param what - The sentence saying what failed, such as `Couldn't save notes.md.`.
 * @param err - The caught value; anything but a `WorkspaceError` reads as an unknown failure.
 * @returns The whole message.
 */
function failureText(what: string, err: unknown): string {
  return `${what} ${t(FAILURE_REASONS[workspaceErrorKind(err)])}`;
}

/** A folder of a workspace in the order its file lists them: restored, or a location not found here. */
type FolderSlot =
  | { kind: "folder"; id: string; result: RestoreFolderResult; location?: string }
  | { kind: "missing"; location: string };

const MISSING_FOLDER_PREFIX = "missing:";

/**
 * The folder at a location of a workspace's file: the one this device found there before, or what
 * the host finds there now. Null when neither knows it.
 */
async function findLocatedFolder(
  home: WorkspaceFolder,
  location: string,
  knownId: string | undefined,
  { restore, resolveRelative }: FindLocatedFolderSources,
): Promise<{ id: string; result: RestoreFolderResult } | null> {
  if (knownId !== undefined) {
    const result = await restore(knownId);
    if (result.status !== "none") {
      return { id: knownId, result };
    }
  }
  const folder = resolveRelative ? await resolveRelative(home, location) : null;
  return folder ? { id: folder.id, result: { status: "restored", folder } } : null;
}

interface FindLocatedFolderSources {
  restore: (id: string) => Promise<RestoreFolderResult>;
  resolveRelative?: (from: WorkspaceFolder, location: string) => Promise<WorkspaceFolder | null>;
}

function missingFolder(location: string): OpenFolder {
  const name = location.split("/").findLast((part) => part !== "" && part !== "." && part !== "..") ?? location;
  return { id: `${MISSING_FOLDER_PREFIX}${location}`, name, folder: null, status: "unavailable", tree: [], location };
}

function isMissingFolder(entry: OpenFolder): boolean {
  return entry.id.startsWith(MISSING_FOLDER_PREFIX);
}

/**
 * The first location two folders would share in the workspace file, such as two folders named
 * `sources` the host can't place, which both become `../sources`; reading the file back would keep one.
 */
function findSharedLocation(
  folders: readonly OpenFolder[],
  located: ReadonlyMap<string, string>,
): { name: string; location: string } | null {
  const seen = new Set<string>();
  for (const entry of folders.slice(1)) {
    const location = located.get(entry.id);
    if (location === undefined) {
      continue;
    }
    if (seen.has(location)) {
      return { name: entry.name, location };
    }
    seen.add(location);
  }
  return null;
}

/**
 * Why a folder the host can't remember, opened through the directory input, can't join this workspace:
 * one Vista remembers would try to restore it on the next start. A workspace already holding such a
 * folder lasts only for the session, so it may take another.
 */
function describeUnrememberedFolder(workspace: OpenWorkspace, picked: WorkspaceFolder): string | null {
  if (picked.accessMode !== "fallback" || workspace.folders.some((entry) => entry.folder?.accessMode === "fallback")) {
    return null;
  }
  return t("app.workspace.unrememberedFolder", { name: picked.name });
}

function describeUnreadableFile(folderName: string): string {
  return t("app.workspace.unreadableFile", { name: folderName });
}

/** The part of User-Agent Client Hints that reads the processor; only Chromium has it, and TypeScript's DOM types do not. */
interface NavigatorWithClientHints {
  userAgentData?: { getHighEntropyValues(hints: string[]): Promise<Partial<CpuArchitecture>> };
}

/**
 * Asks the browser for its processor, which Chromium leaves out of its user agent.
 *
 * @returns The processor, or null where the browser does not say, such as Firefox, or Chromium on a
 *   non-secure origin or under a Permissions Policy that blocks it.
 */
async function readCpuArchitecture(): Promise<CpuArchitecture | null> {
  const clientHints = (navigator as NavigatorWithClientHints).userAgentData;
  if (!clientHints) {
    return null;
  }
  try {
    const { architecture, bitness } = await clientHints.getHighEntropyValues(["architecture", "bitness"]);
    // Chromium answers with empty strings where it cannot tell.
    return architecture && bitness ? { architecture, bitness } : null;
  } catch {
    return null;
  }
}

/**
 * What an update changes, in the interface language when the release translated it, and in English otherwise.
 *
 * @param update - The update on offer.
 * @returns Its summary, or undefined when the release gives none.
 */
function notesFor(update: AvailableUpdate): string | undefined {
  return update.notesByLocale?.[i18n.locale] ?? update.notes;
}

/**
 * The text selected in the document, for Find in Files to search, when it lies on one line; null
 * when nothing is selected, the selection spans lines, or focus is in a field, whose selection is
 * the field's own.
 */
function selectedLine(): string | null {
  const focused = document.activeElement;
  if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) {
    return null;
  }
  const text = window.getSelection()?.toString() ?? "";
  return text !== "" && !/[\r\n]/.test(text) ? text : null;
}
