import { t } from "../i18n";
import type { ViewMode } from "../ports";
import { parseWorkspaceSettings, writeWorkspaceSettings, type WorkspaceSettings } from "./settings";

/** Icons a workspace can show. Each needs a literal `ic-*` class where it renders. */
export const WORKSPACE_ICONS = [
  "folder",
  "book-open",
  "notebook-pen",
  "briefcase",
  "code",
  "house",
  "star",
  "heart",
  "flask-conical",
  "graduation-cap",
  "pen-line",
  "globe",
] as const;
export type WorkspaceIcon = (typeof WORKSPACE_ICONS)[number];
export const DEFAULT_WORKSPACE_ICON: WorkspaceIcon = "folder";

/** The design-system palette's hues. */
export const WORKSPACE_COLORS = ["neutral", "indigo", "emerald", "amber", "rose"] as const;
export type PaletteColor = (typeof WORKSPACE_COLORS)[number];
/** A colour the user picked, as six lowercase hex digits after a `#`. */
export type CustomColor = `#${string}`;
/** A palette hue by name, or a custom colour. */
export type WorkspaceColor = PaletteColor | CustomColor;
export const DEFAULT_WORKSPACE_COLOR: WorkspaceColor = "neutral";

const CUSTOM_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

/**
 * Whether a colour is one of the palette's hues rather than a custom one.
 *
 * @param color - A workspace's colour.
 * @returns Whether it is a palette name.
 */
export function isPaletteColor(color: WorkspaceColor): color is PaletteColor {
  return (WORKSPACE_COLORS as readonly string[]).includes(color);
}

/**
 * Reads a colour from storage or a picker: a palette name, or `#rrggbb` in either case, kept in
 * lowercase. Anything else is the default.
 *
 * @param value - The stored or picked value.
 * @returns The colour.
 */
export function parseWorkspaceColor(value: unknown): WorkspaceColor {
  const palette = WORKSPACE_COLORS.find((color) => color === value);
  if (palette) {
    return palette;
  }
  return typeof value === "string" && CUSTOM_COLOR_PATTERN.test(value)
    ? (value.toLowerCase() as CustomColor)
    : DEFAULT_WORKSPACE_COLOR;
}

export const MAX_WORKSPACE_NAME_LENGTH = 80;

/** Where a workspace's details live: Vista's own storage, or `.vista/workspace.json` in its home folder. */
export type WorkspaceStorage = "device" | "folder";

interface WorkspaceRecordFields {
  id: string;
  name: string;
  icon: WorkspaceIcon;
  color: WorkspaceColor;
  /** The workspace's folders, in order; the first is the home folder. Never empty. */
  folderIds: string[];
  /** Milliseconds since the epoch, or 0 when unknown. */
  lastOpenedAt: number;
  /** Set once the workspace is removed from Recent, until it is opened again; absent otherwise. */
  hiddenFromRecent?: true;
  /**
   * The settings the workspace sets for itself, field by field; absent when it sets none. Stored here
   * only for a workspace on the device: one kept in its folder takes them from its file.
   */
  settings?: WorkspaceSettings;
}

export type WorkspaceRecord = WorkspaceRecordFields &
  (
    | { storage: "device" }
    | {
        storage: "folder";
        /**
         * Which folder on this device each location in `.vista/workspace.json` is, by location.
         * `.` is always the home folder; a location with no entry hasn't been found here yet.
         */
        locations: Readonly<Record<string, string>>;
      }
  );

export interface WorkspaceList {
  version: 1;
  lastWorkspaceId: string | null;
  workspaces: WorkspaceRecord[];
}

export const WORKSPACES_STORAGE_KEY = "vista.workspaces";
export const EMPTY_WORKSPACE_LIST: WorkspaceList = {
  version: 1,
  lastWorkspaceId: null,
  workspaces: [],
};

export interface WorkspaceListRead {
  list: WorkspaceList;
  /**
   * Whether the stored text held something this read could not keep, such as a corrupt list or a
   * workspace without folders. Saving over it loses that data, so the caller keeps a copy first.
   */
  isDamaged: boolean;
}

export function parseWorkspaceList(stored: string | null): WorkspaceListRead {
  if (stored === null) {
    return { list: EMPTY_WORKSPACE_LIST, isDamaged: false };
  }
  const value = parseJson(stored);
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.workspaces)) {
    return { list: EMPTY_WORKSPACE_LIST, isDamaged: true };
  }
  const workspaces: WorkspaceRecord[] = [];
  let isDamaged = false;
  for (const entry of value.workspaces) {
    const workspace = parseWorkspaceRecord(entry);
    if (!workspace || workspaces.some((kept) => kept.id === workspace.id)) {
      isDamaged = true;
      continue;
    }
    workspaces.push(workspace);
  }
  const lastWorkspaceId =
    typeof value.lastWorkspaceId === "string" && workspaces.some((w) => w.id === value.lastWorkspaceId)
      ? value.lastWorkspaceId
      : null;
  return { list: { version: 1, lastWorkspaceId, workspaces }, isDamaged };
}

function parseWorkspaceRecord(value: unknown): WorkspaceRecord | null {
  if (!isRecord(value) || !isNonEmptyString(value.id) || !isFolderIdList(value.folderIds)) {
    return null;
  }
  const fields: WorkspaceRecordFields = {
    id: value.id,
    name: parseName(value.name) ?? t("workspace.untitled"),
    icon: parseIcon(value.icon),
    color: parseWorkspaceColor(value.color),
    folderIds: [...value.folderIds],
    lastOpenedAt:
      typeof value.lastOpenedAt === "number" && Number.isFinite(value.lastOpenedAt) && value.lastOpenedAt >= 0
        ? value.lastOpenedAt
        : 0,
    ...(value.hiddenFromRecent === true ? { hiddenFromRecent: true } : {}),
  };
  if (value.storage !== "folder") {
    return { ...fields, ...withSettings(parseWorkspaceSettings(value.settings)), storage: "device" };
  }
  return {
    ...fields,
    storage: "folder",
    locations: parseLocations(value.locations, fields.folderIds),
  };
}

/**
 * The `settings` field of a workspace that sets these, or none when it sets none, so a workspace that
 * sets nothing has no field.
 */
export function withSettings(settings: WorkspaceSettings | undefined): { settings?: WorkspaceSettings } {
  return settings && Object.keys(settings).length > 0 ? { settings } : {};
}

// Keeps the locations that name one of the workspace's folders; the home location is always its first.
function parseLocations(value: unknown, folderIds: readonly string[]): Record<string, string> {
  const locations: Record<string, string> = {};
  if (isRecord(value)) {
    for (const [location, folderId] of Object.entries(value)) {
      if (isRelativeLocation(location) && typeof folderId === "string" && folderIds.includes(folderId)) {
        locations[location] = folderId;
      }
    }
  }
  locations[HOME_FOLDER_LOCATION] = folderIds[0]!;
  return locations;
}

function isFolderIdList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString) && new Set(value).size === value.length
  );
}

/**
 * Finds the workspace on the device that is exactly one folder, the one Open Folder reopens instead
 * of creating a duplicate. With several, the most recently opened wins.
 */
export function findWorkspaceForFolder(list: WorkspaceList, folderId: string): WorkspaceRecord | null {
  let found: WorkspaceRecord | null = null;
  for (const workspace of list.workspaces) {
    const isExactly =
      workspace.storage === "device" && workspace.folderIds.length === 1 && workspace.folderIds[0] === folderId;
    if (isExactly && (!found || workspace.lastOpenedAt > found.lastOpenedAt)) {
      found = workspace;
    }
  }
  return found;
}

/** How well a workspace's name matches typed text: its start, a word's start, or anywhere in it. */
export type NameMatch = "start" | "word" | "inside";
const NAME_MATCH_ORDER: readonly NameMatch[] = ["start", "word", "inside"];

/**
 * Lowercase, without accents, so `programacao` finds `Programação`. The lowercasing ignores the
 * device's language, so `idea` finds `IDEA` under Turkish too, where `I` would lower to a dotless `ı`.
 */
function foldForSearch(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * Finds typed text in a workspace's name, ignoring case, accents, and the text's outer spaces. Empty
 * text matches every name at its start.
 *
 * @returns Where it matches best, or null when the name doesn't hold it.
 */
export function matchWorkspaceName(name: string, query: string): NameMatch | null {
  const needle = foldForSearch(query.trim());
  const haystack = foldForSearch(name);
  if (haystack.startsWith(needle)) {
    return "start";
  }
  let index = haystack.indexOf(needle);
  if (index === -1) {
    return null;
  }
  for (; index !== -1; index = haystack.indexOf(needle, index + 1)) {
    // The whole character before the match, which outside the Basic Multilingual Plane is two code
    // units. Not `[\p{L}\p{N}]$`: V8 (Node 26) misses such a character with a class before `$`.
    if (!/(?:\p{L}|\p{N})$/u.test(haystack.slice(0, index))) {
      return "word";
    }
  }
  return "inside";
}

/**
 * The workspaces whose names hold typed text, best match first: those it starts, then those with a
 * word it starts, then the rest. Within each, they keep the order given.
 */
export function rankWorkspacesByName<T extends { name: string }>(workspaces: readonly T[], query: string): T[] {
  return workspaces
    .map((workspace) => ({
      workspace,
      match: matchWorkspaceName(workspace.name, query),
    }))
    .filter((entry): entry is { workspace: T; match: NameMatch } => entry.match !== null)
    .sort((a, b) => NAME_MATCH_ORDER.indexOf(a.match) - NAME_MATCH_ORDER.indexOf(b.match))
    .map((entry) => entry.workspace);
}

export type NameCheck = { ok: true; name: string } | { ok: false; message: string };

export function validateWorkspaceName(name: string): NameCheck {
  const trimmed = name.trim();
  if (trimmed === "") {
    return { ok: false, message: t("workspace.nameRequired") };
  }
  if (trimmed.length > MAX_WORKSPACE_NAME_LENGTH) {
    return {
      ok: false,
      message: t("workspace.nameTooLong", { count: MAX_WORKSPACE_NAME_LENGTH }),
    };
  }
  return { ok: true, name: trimmed };
}

function parseName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const check = validateWorkspaceName(value);
  return check.ok ? check.name : null;
}

function parseIcon(value: unknown): WorkspaceIcon {
  return WORKSPACE_ICONS.find((icon) => icon === value) ?? DEFAULT_WORKSPACE_ICON;
}

export interface SessionTab {
  folderId: string;
  /** Path within the folder, with `/` separators. */
  path: string;
  viewMode: ViewMode;
}

export interface Session {
  version: 1;
  tabs: SessionTab[];
  /** Index into `tabs`, or -1 when there are none. */
  activeIndex: number;
  /** Expanded directory paths, by folder id. */
  expanded: Record<string, string[]>;
}

export const sessionStorageKey = (workspaceId: string): string => `vista.session.${workspaceId}`;

export function parseSession(stored: string | null): Session {
  const value = stored === null ? null : parseJson(stored);
  if (!isRecord(value) || value.version !== 1) {
    return { version: 1, tabs: [], activeIndex: -1, expanded: {} };
  }
  const parsed: (SessionTab | null)[] = Array.isArray(value.tabs) ? value.tabs.map(parseSessionTab) : [];
  const tabs = parsed.filter((tab): tab is SessionTab => tab !== null);
  // The stored index counts damaged tabs too, so it is followed to its tab rather than reused as is.
  const storedActive = Number.isInteger(value.activeIndex) ? parsed[value.activeIndex as number] : undefined;
  const activeIndex = tabs.length === 0 ? -1 : storedActive ? tabs.indexOf(storedActive) : 0;
  return {
    version: 1,
    tabs,
    activeIndex,
    expanded: parseExpanded(value.expanded),
  };
}

function parseSessionTab(value: unknown): SessionTab | null {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.folderId) ||
    !isNonEmptyString(value.path) ||
    (value.viewMode !== "raw" && value.viewMode !== "enriched")
  ) {
    return null;
  }
  return {
    folderId: value.folderId,
    path: value.path,
    viewMode: value.viewMode,
  };
}

function parseExpanded(value: unknown): Record<string, string[]> {
  const expanded: Record<string, string[]> = {};
  if (!isRecord(value)) {
    return expanded;
  }
  for (const [folderId, paths] of Object.entries(value)) {
    // Assigning `__proto__` would replace the object's prototype instead of adding a key.
    if (folderId === "__proto__" || !Array.isArray(paths)) {
      continue;
    }
    expanded[folderId] = paths.filter(isNonEmptyString);
  }
  return expanded;
}

/** The details `.vista/workspace.json` carries. Folder locations are relative to the home folder. */
export interface WorkspaceFileDetails {
  name: string;
  icon: WorkspaceIcon;
  color: WorkspaceColor;
  /** Relative locations with `/` separators; the first is always `.`, the home folder. */
  folders: string[];
  /** The settings the workspace sets for itself; empty when it sets none. */
  settings: WorkspaceSettings;
}

export const WORKSPACE_FILE_DIRECTORY = ".vista";
export const WORKSPACE_FILE_PATH = ".vista/workspace.json";
export const HOME_FOLDER_LOCATION = ".";

export type WorkspaceFileRead =
  | {
      status: "ok";
      details: WorkspaceFileDetails;
      /** Every field of the file as read, known or not, so writing it back keeps what this Vista doesn't know. */
      fields: Record<string, unknown>;
    }
  | { status: "unreadable" };

/**
 * Reads `.vista/workspace.json`. A file that isn't JSON, or whose version this Vista doesn't know,
 * is unreadable and must be left as it is; a bad field falls back on its own.
 */
export function parseWorkspaceFile(text: string, homeFolderName: string): WorkspaceFileRead {
  const value = parseJson(text);
  if (!isRecord(value) || value.version !== 1) {
    return { status: "unreadable" };
  }
  const locations = Array.isArray(value.folders) ? value.folders.filter(isRelativeLocation) : [];
  const folders = [HOME_FOLDER_LOCATION, ...new Set(locations.filter((l) => l !== HOME_FOLDER_LOCATION))];
  return {
    status: "ok",
    details: {
      name: parseName(value.name) ?? parseName(homeFolderName) ?? t("workspace.untitled"),
      icon: parseIcon(value.icon),
      color: parseWorkspaceColor(value.color),
      folders,
      settings: parseWorkspaceSettings(value.settings),
    },
    fields: value,
  };
}

/**
 * Writes `.vista/workspace.json`, which stays version 1 so earlier versions still read it. The fields
 * the file held that this Vista doesn't know are kept, in their place, so a later version's additions
 * survive; a field the file lacked comes after them.
 *
 * @param details - The workspace's details.
 * @param fields - The file's fields as last read, if it was read.
 * @returns The file's text.
 */
export function serializeWorkspaceFile(details: WorkspaceFileDetails, fields: Record<string, unknown> = {}): string {
  const { name, icon, color, folders } = details;
  const settings = writeWorkspaceSettings(fields.settings, details.settings);
  return `${JSON.stringify({ ...fields, version: 1, name, icon, color, folders, settings }, null, 2)}
`;
}

/** A location the file may name: relative, with `/` separators, and not a drive or absolute path. */
function isRelativeLocation(value: unknown): value is string {
  return isNonEmptyString(value) && !value.startsWith("/") && !value.includes("\\") && !/^[A-Za-z]:/.test(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
