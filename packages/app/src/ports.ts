/** Platform host kinds supported by the shared application. */
export type AppPlatform = "native" | "web";

/** Presentation mode for document content. */
export type ViewMode = "raw" | "enriched";

/** A folder the host gave access to. A workspace holds one or more of them. */
export interface WorkspaceFolder {
  /** Opaque identifier, stable across restarts for a folder the host remembers. */
  id: string;
  /** Human-readable folder name. */
  name: string;
  /** Platform-specific root path or uri reference. */
  rootPath: string;
  /**
   * How this folder is accessed. `"direct"` means reads and writes go straight
   * to the file system. `"fallback"` means the host could not get direct write access
   * (for example, an unsupported browser) and writes take a different, more limited
   * path such as downloading a file instead of writing it in place. Omitted or
   * `"direct"` on platforms that only ever have one access mode, such as native hosts.
   */
  accessMode?: "direct" | "fallback";
}

/** Node in the workspace file tree. */
export interface WorkspaceNode {
  /** Unique identifier for the node within the workspace tree. */
  id: string;
  /** Name of the file or directory. */
  name: string;
  /** Path relative to the root of the folder the tree was read from, with `/` separators. */
  path: string;
  /** Whether this node is a file or directory. */
  kind: "file" | "directory";
  /** Normalized file extension without leading dot, if kind is 'file'. */
  extension?: string;
  /** Child nodes if kind is 'directory'. */
  children?: WorkspaceNode[];
  /** True for a directory the host could not list, such as one the user has no permission to read. */
  isUnreadable?: boolean;
}

/** In-memory document buffer representing an open file. */
export interface FileDocument {
  /** Path of the file relative to the root of the folder it belongs to, with `/` separators. */
  path: string;
  /** File name with extension. */
  name: string;
  /** File extension without leading dot. */
  extension: string;
  /** Current in-memory content of the document. */
  content: string;
  /** Indicates whether the buffer contains unsaved modifications. */
  isDirty: boolean;
}

/**
 * Outcome of trying to reopen a remembered folder without showing a picker.
 *
 * - `"restored"`: the folder was reopened and is ready to read.
 * - `"needs-permission"`: the folder is remembered, but the host needs a user gesture before it
 *   may access it again (web). Call `restoreFolder(id, { interactive: true })` from a click handler.
 * - `"unavailable"`: the folder is remembered but can no longer be opened (deleted, moved, or
 *   access revoked). The host keeps remembering it until `forgetFolder`.
 * - `"none"`: no folder is remembered under that id, or the host cannot remember folders at all.
 */
export type RestoreFolderResult =
  | { status: "restored"; folder: WorkspaceFolder }
  | { status: "needs-permission"; name: string }
  | { status: "unavailable"; name: string }
  | { status: "none" };

/**
 * What identifies one version of a file on disk. Two stats are the same version when `size` and
 * `modifiedAt` match; hosts never compare them any other way.
 */
export interface FileStat {
  /** Size in bytes. */
  size: number;
  /** Last modification time, in milliseconds since the Unix epoch. */
  modifiedAt: number;
  /**
   * Creation time, in milliseconds since the Unix epoch, for search's `created:` filter. A host that
   * can't tell, such as the browser, leaves it out. It is not part of the version.
   */
  createdAt?: number;
}

/** A file's bytes and the version they were read from. */
export interface FileContents {
  bytes: Uint8Array<ArrayBuffer>;
  stat: FileStat;
}

/** The kinds of workspace failure, which the interface words and branches on. */
export const WORKSPACE_ERROR_KINDS = [
  "permission-denied",
  "not-found",
  "already-exists",
  "unsupported",
  "conflict",
  "unknown",
] as const;

/**
 * Why a workspace operation failed. `"conflict"`: the file on disk is not the version the caller
 * expected, because something else changed, created, or deleted it. `"not-found"` also covers a
 * folder that is no longer open in this session. `"unknown"`: nothing recognized the failure.
 */
export type WorkspaceErrorKind = (typeof WORKSPACE_ERROR_KINDS)[number];

/**
 * A failed workspace operation, as every adapter reports it. The interface shows its own message for
 * the `kind`; the `message` describes the failure for the console and is never shown, and `cause`
 * holds the platform's error when there was one. `docs/specs/errors.md` describes the kinds.
 */
export class WorkspaceError extends Error {
  readonly kind: WorkspaceErrorKind;

  constructor(kind: WorkspaceErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "WorkspaceError";
    this.kind = kind;
  }
}

/** How one folder lies relative to another, as `relate(a, b)` reports it from `a`'s side. */
export type FolderRelation = "same" | "contains" | "inside" | "separate";

/**
 * The id under which a host keeps the folder an earlier Vista remembered as its last folder, so the
 * shared app can turn it into a workspace once. A host with no such folder reports `"none"` for it.
 */
export const LEGACY_FOLDER_ID = "last-folder";

/**
 * Host capabilities for accessing, reading, and persisting local files and folders. Hosts deal only
 * in folders; which folders form a workspace is the shared app's business. Every file operation
 * names the folder it acts on, and paths are relative to that folder's root, with `/` separators.
 */
export interface WorkspaceCapability {
  /** Whether workspace filesystem access is supported in the current environment. */
  readonly isSupported: boolean;
  /**
   * Prompts the user to pick a local folder and remembers access to it under its id, where the host
   * can remember folders. Picking a folder the host already remembers returns the same id.
   *
   * @returns The picked folder, or null if the user cancelled.
   */
  pickFolder(): Promise<WorkspaceFolder | null>;
  /**
   * Reopens a remembered folder without showing a picker.
   *
   * @param options - `interactive: true` allows the host to show a permission prompt, and MUST only
   *   be passed from a user gesture such as a click handler. With `false`, the host never prompts.
   * @returns The restore outcome. Rejects only on unexpected failures; a missing or inaccessible
   *   folder resolves to `"unavailable"` instead.
   */
  restoreFolder(id: string, options: { interactive: boolean }): Promise<RestoreFolderResult>;
  /** Drops the host's record of a folder. Nothing on disk changes; an unknown id is ignored. */
  forgetFolder(id: string): Promise<void>;
  /**
   * Says whether `a` is the same folder as `b`, contains it, is inside it, or is separate from it.
   *
   * @throws If either folder can no longer be reached.
   */
  relate(a: WorkspaceFolder, b: WorkspaceFolder): Promise<FolderRelation>;
  /**
   * Finds and remembers a folder from a location relative to another one, such as `../sources`.
   * Only hosts that can turn a path into a folder without a picker provide it.
   *
   * @returns The folder, or null when nothing readable is there.
   */
  resolveRelative?(from: WorkspaceFolder, relativePath: string): Promise<WorkspaceFolder | null>;
  /**
   * Where `to` is relative to `from`, such as `../sources` or `drafts/2024`, with `/` separators;
   * `.` when they are the same folder.
   *
   * @returns The location, or null when the host can't tell, such as a browser asked about a folder
   *   outside `from`.
   */
  relativeLocation?(from: WorkspaceFolder, to: WorkspaceFolder): Promise<string | null>;
  /**
   * Opens the operating system's file manager with an entry selected. Only hosts with a file
   * manager provide it.
   *
   * @param path - The entry, relative to the folder; `""` is the folder itself.
   * @throws If the entry does not exist or the file manager cannot be opened.
   */
  reveal?(folder: WorkspaceFolder, path: string): Promise<void>;
  /**
   * Scans and returns the directory tree of a folder.
   *
   * @returns A promise resolving to the list of root nodes in the directory tree.
   */
  readTree(folder: WorkspaceFolder): Promise<WorkspaceNode[]>;
  /**
   * Reads a file's current version without reading its bytes.
   *
   * @returns The file's stat, or null when no file exists at path.
   */
  stat(folder: WorkspaceFolder, path: string): Promise<FileStat | null>;
  /**
   * Reads a file's bytes and the version they belong to.
   *
   * @throws If no file exists at path or it cannot be read.
   */
  readFile(folder: WorkspaceFolder, path: string): Promise<FileContents>;
  /**
   * Replaces a file's bytes. A reader never sees a partly written file: the host writes the new
   * bytes beside the file and swaps them in, or uses a platform write with the same guarantee.
   *
   * @param options - `expected`: the version the caller last read or wrote. When the file on disk
   *   is a different version or no longer exists, the write does not happen and the promise rejects
   *   with a `WorkspaceError` of kind `"conflict"`. Omit it to overwrite whatever is there.
   * @returns The version just written.
   * @throws `WorkspaceError` `"conflict"` as described above; otherwise, if the file cannot be written.
   */
  writeFile(
    folder: WorkspaceFolder,
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
    options?: { expected?: FileStat },
  ): Promise<FileStat>;
  /**
   * Creates a new, empty file at the given path.
   *
   * @throws If an entry already exists at path, or an intermediate segment is not a directory.
   */
  createFile(folder: WorkspaceFolder, path: string): Promise<void>;
  /**
   * Creates a new, empty directory at the given path.
   *
   * @throws If an entry already exists at path, or an intermediate segment is not a directory.
   */
  createDirectory(folder: WorkspaceFolder, path: string): Promise<void>;
  /**
   * Moves or renames a file or directory. A rename is a move within the same parent directory.
   * Directory moves are recursive. On the web host this is implemented as a copy followed by a
   * delete (the File System Access API has no native move), so it is not atomic: a failure
   * partway through leaves the source in place rather than risking data loss, and the error
   * propagates for the caller to handle. The native host performs an atomic rename.
   *
   * @throws If fromPath does not exist, or an entry already exists at toPath.
   */
  move(folder: WorkspaceFolder, fromPath: string, toPath: string): Promise<void>;
  /**
   * Permanently deletes a file or directory. Directory deletion is recursive. This cannot be undone.
   *
   * @throws If path does not exist.
   */
  remove(folder: WorkspaceFolder, path: string): Promise<void>;
}

/** Host window behavior the application takes part in. */
export interface WindowCapability {
  /**
   * Registers a check that runs when the user asks to close the window. The window closes only
   * when the check resolves true; a check that rejects lets the window close, so a fault never
   * traps the user.
   *
   * @returns A function that removes the check.
   */
  onCloseRequested(check: () => Promise<boolean>): () => void;
  /**
   * The window's own buttons and dragging, for a host whose window has no system frame, so the
   * application draws them in its title bar. Absent where the system draws the frame, or there is none.
   */
  controls?: WindowControls;
}

/** What a window's frame does, for an application that draws the frame itself. */
export interface WindowControls {
  minimize(): Promise<void>;
  /** Maximizes the window, or restores it when it is maximized. */
  toggleMaximize(): Promise<void>;
  /** Asks to close the window, as the frame's close button does, so the `onCloseRequested` check runs. */
  close(): Promise<void>;
  /** Moves the window with the pointer, from a press on the title bar until it is released. */
  startDragging(): Promise<void>;
  /**
   * Shows the system's window layouts, as Windows does when the pointer rests on a frame's Maximize
   * button. Absent where the system has none to show.
   */
  showSnapLayouts?(): Promise<void>;
  /**
   * Calls `listener` with whether the window is maximized, once soon after and again whenever it
   * changes.
   *
   * @returns A function that stops the calls.
   */
  watchMaximized(listener: (isMaximized: boolean) => void): () => void;
}

/** A newer version of the desktop app, ready to install. */
export interface AvailableUpdate {
  /** The new version, such as `0.3.0`. */
  version: string;
  /**
   * A sentence on what the new version changes, from its changelog entry, when the release source gives one.
   * It is shown as plain text.
   */
  notes?: string;
  /**
   * `notes` in other languages, by locale, such as `{ "pt-BR": "…" }`, from the version's translated changelog
   * entries. The app shows the one in the interface language, and `notes` for a language with none.
   */
  notesByLocale?: Readonly<Record<string, string>>;
  /** The day the version was released, as `YYYY-MM-DD`, when the release source gives one. */
  date?: string;
  /**
   * Downloads, verifies, and installs the update, then restarts the app. It may not return: on
   * Windows the installer ends the running app itself.
   *
   * @throws When the download, the signature check, or the installation fails.
   */
  install(): Promise<void>;
}

/** Updates for hosts that ship as installed apps. */
export interface UpdaterCapability {
  /**
   * Asks the release source whether a newer version exists.
   *
   * @returns The update, or null when the app is up to date.
   * @throws When the release source cannot be reached or its answer is invalid.
   */
  check(): Promise<AvailableUpdate | null>;
}

/** Host or shared capability for managing application theme preferences. */
export interface ThemeCapability {
  /** Current active theme scheme. */
  theme: "light" | "dark";
  /**
   * Sets the active theme explicitly.
   *
   * @param theme - The desired theme scheme.
   */
  setTheme(theme: "light" | "dark"): void;
  /** Toggles between light and dark themes. */
  toggleTheme(): void;
}

/** Capabilities and platform information supplied by a Vista host. */
export interface AppAdapter {
  /** Platform currently hosting the shared application. */
  platform: AppPlatform;
  /** Workspace filesystem operations provided by the host. */
  workspace: WorkspaceCapability;
  /** Optional theme management provided by or synchronized with the host. */
  theme?: ThemeCapability;
  /**
   * Window behavior, for hosts that own their window. A browser tab has none: the application
   * uses the page's unload warning there instead.
   */
  window?: WindowCapability;
  /** Updates for an installed app. The web app has none: a reload loads the current version. */
  updater?: UpdaterCapability;
  /**
   * Opens a web address in the system's browser, or a `mailto:` address in its mail app, for hosts where
   * a link does not open by itself. The web app has none: a link opens in a new browser tab there.
   *
   * @param url - An absolute `http:`, `https:`, or `mailto:` address.
   * @throws If the address has another scheme, or nothing on the system can open it.
   */
  openUrl?(url: string): Promise<void>;
}
