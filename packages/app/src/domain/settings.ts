import { DEFAULT_APPEARANCE_SETTINGS, parseAppearanceSettings, type AppearanceSettings } from "./appearance";

/** Presentation and input options of the raw editor. */
export interface EditorSettings {
  lineNumbers: boolean;
  minimap: boolean;
  vim: boolean;
  wordWrap: boolean;
}

/**
 * How a Markdown note's front matter shows: as read-only properties above the rich text, hidden from
 * it, or by opening the note in the raw view. Rich text never rewrites it in any of them.
 */
export type FrontMatterDisplay = "properties" | "hidden" | "raw";

export const FRONT_MATTER_DISPLAYS: readonly FrontMatterDisplay[] = ["properties", "hidden", "raw"];

/** Limits on the files Vista opens, and how it shows them. */
export interface FileSettings {
  /** Largest file Vista opens, in megabytes (1 MB = 1,048,576 bytes). A whole number in range. */
  maxOpenSizeMb: number;
  frontMatter: FrontMatterDisplay;
}

/** When the desktop app asks for a newer version. */
export interface UpdateSettings {
  /** Whether to check at every start. Off by default, so Vista makes no update request the user didn't ask for. */
  checkAtStartup: boolean;
  /**
   * The version whose update notice the user dismissed, so the notice stays away until a newer one
   * is out. Null when none was dismissed.
   */
  dismissedVersion: string | null;
}

/** How the shell is laid out. */
export interface LayoutSettings {
  /** Width of the explorer's column, which the Search view shares, in pixels. A whole number in range. */
  explorerWidth: number;
}

/** User preferences, stored by the browser or webview under `SETTINGS_STORAGE_KEY`. */
export interface Settings {
  version: 1;
  appearance: AppearanceSettings;
  editor: EditorSettings;
  files: FileSettings;
  updates: UpdateSettings;
  layout: LayoutSettings;
  /**
   * The user's keyboard shortcut choices: the whole list of keys of each command whose list differs
   * from its default, by command id. Read as stored; which commands and keys apply is settled when
   * the commands are built.
   */
  shortcuts: Readonly<Record<string, readonly string[]>>;
}

export const SETTINGS_STORAGE_KEY = "vista.settings";

export const MIN_OPEN_SIZE_MB = 1;
/** A file read whole into memory past this point risks the tab's memory limit in Chromium. */
export const MAX_OPEN_SIZE_MB_LIMIT = 512;

export const MIN_EXPLORER_WIDTH = 200;
export const MAX_EXPLORER_WIDTH = 480;

/** Longer than any version Vista publishes, such as `1.2.3-beta.4`, and short enough to bound a damaged store. */
const MAX_VERSION_LENGTH = 64;

/** The sections of `vista.settings` whose fields the settings registry declares. */
export type RegistrySection = "editor" | "files" | "updates" | "layout";

/** How a setting shows as a row in its section of Settings, or null for one with no row of its own there. */
export type SettingControl = "switch" | "number" | "choice" | null;

/**
 * One setting, declared once: its key, default, validation, the section and kind of row it shows
 * in, and whether a workspace may set it for itself.
 */
export type SettingDefinition = {
  [S in RegistrySection]: {
    [K in keyof Settings[S] & string]: {
      section: S;
      key: K;
      default: Settings[S][K];
      /** Whether a stored value can be kept; anything else falls back, field by field. */
      isValid: (value: unknown) => value is Settings[S][K];
      control: SettingControl;
      isWorkspaceSettable: boolean;
    };
  }[keyof Settings[S] & string];
}[RegistrySection];

const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";

/**
 * Every setting of the editor, files, updates, and layout sections, in the order Settings lists
 * them. Appearance and shortcuts are read on their own, and none of them is a workspace's to set:
 * they belong to the user and the device, not to a folder.
 */
export const SETTING_DEFINITIONS: readonly SettingDefinition[] = [
  // The editor's defaults suit prose and narrow screens, the common case for Markdown and plain-text notes.
  editorSwitch("lineNumbers", true),
  editorSwitch("wordWrap", true),
  editorSwitch("minimap", false),
  editorSwitch("vim", false),
  {
    section: "files",
    key: "maxOpenSizeMb",
    // Far above a note or a spreadsheet export, and below where the editors stop responding.
    default: 10,
    isValid: isValidOpenSizeMb,
    control: "number",
    isWorkspaceSettable: true,
  },
  {
    section: "files",
    key: "frontMatter",
    default: "properties",
    isValid: (value): value is FrontMatterDisplay => FRONT_MATTER_DISPLAYS.some((display) => display === value),
    control: "choice",
    isWorkspaceSettable: true,
  },
  {
    section: "updates",
    key: "checkAtStartup",
    // Off, so Vista makes no update request the user didn't ask for.
    default: false,
    isValid: isBoolean,
    control: null,
    isWorkspaceSettable: false,
  },
  {
    section: "updates",
    key: "dismissedVersion",
    default: null,
    isValid: (value): value is string =>
      typeof value === "string" && value !== "" && value.length <= MAX_VERSION_LENGTH,
    control: null,
    isWorkspaceSettable: false,
  },
  {
    section: "layout",
    key: "explorerWidth",
    default: 256,
    isValid: isValidExplorerWidth,
    control: null,
    isWorkspaceSettable: false,
  },
];

function editorSwitch(key: keyof EditorSettings, defaultValue: boolean): SettingDefinition {
  return {
    section: "editor",
    key,
    default: defaultValue,
    isValid: isBoolean,
    control: "switch",
    isWorkspaceSettable: true,
  };
}

/** The settings of one section, in the order Settings lists them. */
export function settingsOf(section: RegistrySection): readonly SettingDefinition[] {
  return SETTING_DEFINITIONS.filter((definition) => definition.section === section);
}

// Each section's fields from the registry: its stored value where valid, its default otherwise.
function parseSection<S extends RegistrySection>(section: S, value: unknown): Settings[S] {
  const stored = isRecord(value) ? value : {};
  return Object.fromEntries(
    settingsOf(section).map((definition) => {
      const field = Object.hasOwn(stored, definition.key) ? stored[definition.key] : undefined;
      return [definition.key, definition.isValid(field) ? field : definition.default];
    }),
    // The registry declares every field of the section, each with a value of its type.
  ) as unknown as Settings[S];
}

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = parseSection("editor", undefined);
export const DEFAULT_FILE_SETTINGS: FileSettings = parseSection("files", undefined);
export const DEFAULT_UPDATE_SETTINGS: UpdateSettings = parseSection("updates", undefined);
export const DEFAULT_LAYOUT_SETTINGS: LayoutSettings = parseSection("layout", undefined);

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  appearance: DEFAULT_APPEARANCE_SETTINGS,
  editor: DEFAULT_EDITOR_SETTINGS,
  files: DEFAULT_FILE_SETTINGS,
  updates: DEFAULT_UPDATE_SETTINGS,
  layout: DEFAULT_LAYOUT_SETTINGS,
  shortcuts: {},
};

export const BYTES_PER_MB = 1024 * 1024;

/** Whether a value can be stored as the file size limit. */
export function isValidOpenSizeMb(value: unknown): value is number {
  return (
    Number.isInteger(value) && (value as number) >= MIN_OPEN_SIZE_MB && (value as number) <= MAX_OPEN_SIZE_MB_LIMIT
  );
}

/**
 * Reads stored settings. Anything unreadable falls back to the defaults, field by field, so a
 * damaged or hand-edited value never stops the app from starting.
 *
 * @param stored - The stored JSON text, or null when nothing is stored.
 * @returns Complete settings.
 */
export function parseSettings(stored: string | null): Settings {
  if (stored === null) {
    return DEFAULT_SETTINGS;
  }
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (!isRecord(value) || value.version !== 1) {
    return DEFAULT_SETTINGS;
  }
  return {
    version: 1,
    appearance: parseAppearanceSettings(value.appearance),
    editor: parseSection("editor", value.editor),
    files: parseSection("files", value.files),
    updates: parseSection("updates", value.updates),
    layout: parseSection("layout", value.layout),
    shortcuts: parseShortcutSettings(value.shortcuts),
  };
}

/** Whether a value can be stored as the explorer's width. */
export function isValidExplorerWidth(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= MIN_EXPLORER_WIDTH && (value as number) <= MAX_EXPLORER_WIDTH;
}

/** Keeps each entry that is a list, and in it each key that is a non-empty string. */
function parseShortcutSettings(value: unknown): Record<string, string[]> {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([id, keys]) =>
      Array.isArray(keys) ? [[id, keys.filter((key): key is string => typeof key === "string" && key !== "")]] : [],
    ),
  );
}

/** The sections holding settings a workspace may set for itself. */
export type WorkspaceSection = "editor" | "files";

/**
 * The settings a workspace sets for itself, field by field: only the fields it changed, each valid.
 * Every other setting follows Vista's. Stored with the workspace's other details, on the device or in
 * `.vista/workspace.json`, in the shape of `vista.settings`.
 */
export interface WorkspaceSettings {
  editor?: Partial<EditorSettings>;
  files?: Partial<FileSettings>;
}

type WorkspaceSettingDefinition = Extract<SettingDefinition, { section: WorkspaceSection }>;

const WORKSPACE_SETTINGS = SETTING_DEFINITIONS.filter(
  (definition): definition is WorkspaceSettingDefinition =>
    definition.isWorkspaceSettable && (definition.section === "editor" || definition.section === "files"),
);

/**
 * Reads the settings a workspace stored. A field that is not one a workspace may set, or that fails
 * its setting's validation, is ignored, so the workspace follows Vista's value for it.
 *
 * @param value - The stored `settings` value.
 * @returns The valid fields, by section; an empty object when there are none.
 */
export function parseWorkspaceSettings(value: unknown): WorkspaceSettings {
  const parsed: Record<string, Record<string, unknown>> = {};
  if (!isRecord(value)) {
    return parsed;
  }
  for (const { section, key, isValid } of WORKSPACE_SETTINGS) {
    const stored = Object.hasOwn(value, section) ? value[section] : undefined;
    if (isRecord(stored) && Object.hasOwn(stored, key) && isValid(stored[key])) {
      parsed[section] = { ...parsed[section], [key]: stored[key] };
    }
  }
  return parsed;
}

/**
 * The settings in force: Vista's, with each field the open workspace sets in its place. The app
 * reads every setting through this, so a setting a workspace may set needs no other change to apply.
 *
 * @param vista - Vista's settings.
 * @param workspace - The open workspace's settings, if any.
 * @returns The settings in force; Vista's own object when the workspace sets none.
 */
export function resolveSettings(vista: Settings, workspace: WorkspaceSettings | undefined): Settings {
  if (!workspace || (workspace.editor === undefined && workspace.files === undefined)) {
    return vista;
  }
  return {
    ...vista,
    editor: { ...vista.editor, ...workspace.editor },
    files: { ...vista.files, ...workspace.files },
  };
}

/**
 * Whether a workspace sets a setting for itself.
 *
 * @param settings - The workspace's settings.
 * @param section - The setting's section.
 * @param key - The setting's key.
 */
export function isSetByWorkspace<S extends WorkspaceSection>(
  settings: WorkspaceSettings | undefined,
  section: S,
  key: keyof Settings[S] & string,
): boolean {
  const fields: Record<string, unknown> | undefined = settings?.[section];
  return fields !== undefined && Object.hasOwn(fields, key);
}

/**
 * A workspace's settings with one field set, even to Vista's value, so the workspace keeps it when
 * Vista's changes; or removed, so it follows Vista's again.
 *
 * @param settings - The workspace's settings.
 * @param section - The setting's section.
 * @param key - The setting's key.
 * @param value - The value to set, or undefined to remove the field.
 * @returns New settings, without a section left empty.
 */
export function withWorkspaceSetting<S extends WorkspaceSection, K extends keyof Settings[S] & string>(
  settings: WorkspaceSettings,
  section: S,
  key: K,
  value: Settings[S][K] | undefined,
): WorkspaceSettings {
  const fields: Record<string, unknown> = { ...settings[section] };
  const next: WorkspaceSettings = { ...settings };
  if (value === undefined) {
    delete fields[key];
  } else {
    fields[key] = value;
  }
  if (Object.keys(fields).length === 0) {
    delete next[section];
  } else {
    next[section] = fields;
  }
  return next;
}

/**
 * Splits a change to the editor switches by where each one is in force: the workspace's value for a
 * setting it sets, Vista's otherwise, so a toggle always changes what the user sees.
 *
 * @param settings - The open workspace's settings, if a workspace is open.
 * @param changes - The editor settings to change.
 * @returns The workspace's new settings, or null when none of its own changed; and Vista's changes.
 */
export function splitEditorChanges(
  settings: WorkspaceSettings | undefined,
  changes: Partial<EditorSettings>,
): { workspace: WorkspaceSettings | null; vista: Partial<EditorSettings> } {
  let workspace: WorkspaceSettings | null = null;
  const vista: Partial<EditorSettings> = {};
  for (const key of Object.keys(changes) as (keyof EditorSettings)[]) {
    const value = changes[key];
    if (value === undefined) {
      continue;
    }
    if (isSetByWorkspace(settings, "editor", key)) {
      workspace = withWorkspaceSetting(workspace ?? settings ?? {}, "editor", key, value);
    } else {
      vista[key] = value;
    }
  }
  return { workspace, vista };
}

/**
 * The `settings` to write into `.vista/workspace.json`: what the file held, with each field a workspace
 * may set replaced by the workspace's value, or removed when it sets none. Fields this Vista doesn't
 * know, and values it can't read, are kept as they were, so a later version's additions survive.
 *
 * @param stored - The `settings` value the file held when it was read, if any.
 * @param settings - The workspace's settings.
 * @returns The value to write, or undefined when there is nothing to write.
 */
export function writeWorkspaceSettings(stored: unknown, settings: WorkspaceSettings): unknown {
  const isSettingAny = settings.editor !== undefined || settings.files !== undefined;
  if (!isRecord(stored) && !isSettingAny) {
    return stored;
  }
  const written: Record<string, unknown> = isRecord(stored) ? { ...stored } : {};
  for (const { section, key, isValid } of WORKSPACE_SETTINGS) {
    const fields: Record<string, unknown> | undefined = settings[section];
    const value = fields?.[key];
    const kept = written[section];
    if (value !== undefined) {
      written[section] = { ...(isRecord(kept) ? kept : {}), [key]: value };
    } else if (isRecord(kept) && Object.hasOwn(kept, key) && isValid(kept[key])) {
      // A value this Vista read was the workspace's, and the workspace no longer sets it.
      const others = { ...kept };
      delete others[key];
      written[section] = others;
    }
  }
  for (const [section, fields] of Object.entries(written)) {
    if (isRecord(fields) && Object.keys(fields).length === 0) {
      delete written[section];
    }
  }
  return Object.keys(written).length === 0 ? undefined : written;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
