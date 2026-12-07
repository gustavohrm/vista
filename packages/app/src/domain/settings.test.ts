import { describe, expect, it } from "vitest";

import {
  DEFAULT_SETTINGS,
  MAX_EXPLORER_WIDTH,
  MAX_OPEN_SIZE_MB_LIMIT,
  MIN_EXPLORER_WIDTH,
  MIN_OPEN_SIZE_MB,
  isSetByWorkspace,
  parseSettings,
  parseWorkspaceSettings,
  resolveSettings,
  splitEditorChanges,
  SETTING_DEFINITIONS,
  withWorkspaceSetting,
  writeWorkspaceSettings,
} from "./settings";

describe("parseSettings", () => {
  it("reads a stored explorer width within its range", () => {
    const stored = JSON.stringify({ version: 1, layout: { explorerWidth: 320 } });

    expect(parseSettings(stored).layout).toEqual({ explorerWidth: 320 });
  });

  it.each([MIN_EXPLORER_WIDTH - 1, MAX_EXPLORER_WIDTH + 1, 300.5, "300", null])(
    "falls back to the default explorer width for %j",
    (explorerWidth) => {
      const stored = JSON.stringify({ version: 1, layout: { explorerWidth } });

      expect(parseSettings(stored).layout).toEqual(DEFAULT_SETTINGS.layout);
    },
  );

  it("uses the defaults when nothing is stored", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("reads stored editor settings", () => {
    const stored = JSON.stringify({
      version: 1,
      editor: { lineNumbers: false, minimap: true, vim: true, wordWrap: false },
    });

    expect(parseSettings(stored)).toEqual({
      ...DEFAULT_SETTINGS,
      editor: { lineNumbers: false, minimap: true, vim: true, wordWrap: false },
    });
  });

  it("reads stored shortcut lists, keeping each list and its string keys", () => {
    const stored = JSON.stringify({
      version: 1,
      shortcuts: { "goto.line": ["Mod+G", 3, "", "Mod+L"], "tabs.close": [], save: "Mod+S", find: null },
    });

    expect(parseSettings(stored).shortcuts).toEqual({ "goto.line": ["Mod+G", "Mod+L"], "tabs.close": [] });
  });

  it("reads no shortcut changes when the field is not an object", () => {
    expect(parseSettings(JSON.stringify({ version: 1, shortcuts: ["Mod+G"] })).shortcuts).toEqual({});
  });

  it("reads the stored file size limit", () => {
    const stored = JSON.stringify({ version: 1, files: { maxOpenSizeMb: 50 } });

    expect(parseSettings(stored)).toEqual({
      ...DEFAULT_SETTINGS,
      files: { ...DEFAULT_SETTINGS.files, maxOpenSizeMb: 50 },
    });
  });

  it.each(["properties", "hidden", "raw"])("reads the stored front matter display %s", (frontMatter) => {
    const stored = JSON.stringify({ version: 1, files: { frontMatter } });

    expect(parseSettings(stored).files).toEqual({ ...DEFAULT_SETTINGS.files, frontMatter });
  });

  it("shows front matter as properties when nothing or something unknown is stored", () => {
    expect(DEFAULT_SETTINGS.files.frontMatter).toBe("properties");
    expect(parseSettings(JSON.stringify({ version: 1, files: { frontMatter: "table" } })).files.frontMatter).toBe(
      "properties",
    );
  });

  it("keeps a valid front matter display when the size limit is damaged", () => {
    const stored = JSON.stringify({ version: 1, files: { maxOpenSizeMb: "big", frontMatter: "raw" } });

    expect(parseSettings(stored).files).toEqual({
      maxOpenSizeMb: DEFAULT_SETTINGS.files.maxOpenSizeMb,
      frontMatter: "raw",
    });
  });

  it("reads the stored update setting", () => {
    const stored = JSON.stringify({ version: 1, updates: { checkAtStartup: true } });

    expect(parseSettings(stored)).toEqual({
      ...DEFAULT_SETTINGS,
      updates: { checkAtStartup: true, dismissedVersion: null },
    });
  });

  it("keeps a dismissed version as long as the longest version allowed", () => {
    const version = "1".repeat(64);
    const stored = JSON.stringify({ version: 1, updates: { checkAtStartup: true, dismissedVersion: version } });

    expect(parseSettings(stored).updates.dismissedVersion).toBe(version);
  });

  it("keeps the dismissed version when the startup switch is mistyped", () => {
    const stored = JSON.stringify({ version: 1, updates: { checkAtStartup: "yes", dismissedVersion: "0.4.0" } });

    expect(parseSettings(stored).updates).toEqual({ checkAtStartup: false, dismissedVersion: "0.4.0" });
  });

  it("reads the version whose update notice was dismissed", () => {
    const stored = JSON.stringify({ version: 1, updates: { checkAtStartup: true, dismissedVersion: "0.4.0" } });

    expect(parseSettings(stored).updates).toEqual({ checkAtStartup: true, dismissedVersion: "0.4.0" });
  });

  it.each([
    ["mistyped", 4],
    ["empty", ""],
    ["longer than any version", "1".repeat(65)],
  ])("dismisses no version when the stored one is %s, and keeps the other update setting", (_case, dismissed) => {
    const stored = JSON.stringify({ version: 1, updates: { checkAtStartup: true, dismissedVersion: dismissed } });

    expect(parseSettings(stored).updates).toEqual({ checkAtStartup: true, dismissedVersion: null });
  });

  it.each([
    ["missing, as in settings stored before it existed", { version: 1, editor: { vim: true } }],
    ["mistyped", { version: 1, updates: { checkAtStartup: "yes" } }],
  ])("leaves startup update checks off when the setting is %s", (_case, stored) => {
    expect(parseSettings(JSON.stringify(stored)).updates).toEqual({ checkAtStartup: false, dismissedVersion: null });
  });

  it("keeps the stored editor settings when the file settings are damaged", () => {
    const stored = JSON.stringify({ version: 1, editor: { vim: true }, files: "big" });

    expect(parseSettings(stored)).toEqual({
      ...DEFAULT_SETTINGS,
      editor: { ...DEFAULT_SETTINGS.editor, vim: true },
    });
  });

  it.each([
    ["zero", 0],
    ["a fraction", 2.5],
    ["below the minimum", MIN_OPEN_SIZE_MB - 1],
    ["above the maximum", MAX_OPEN_SIZE_MB_LIMIT + 1],
    ["text", "10"],
  ])("uses the default file size limit for %s", (_case, maxOpenSizeMb) => {
    const stored = JSON.stringify({ version: 1, files: { maxOpenSizeMb } });

    expect(parseSettings(stored).files).toEqual(DEFAULT_SETTINGS.files);
  });

  it("uses the default file size limit for a number too large to represent", () => {
    // Written as text, because `JSON.stringify` would turn the infinity `JSON.parse` reads here into null.
    const stored = '{ "version": 1, "files": { "maxOpenSizeMb": 1e999 } }';

    expect(parseSettings(stored).files).toEqual(DEFAULT_SETTINGS.files);
  });

  it("falls back to the default for each missing or mistyped field", () => {
    const stored = JSON.stringify({ version: 1, editor: { vim: true, minimap: "yes" } });

    expect(parseSettings(stored).editor).toEqual({ ...DEFAULT_SETTINGS.editor, vim: true });
  });

  it.each([
    ["text that is not JSON", "{"],
    ["another version", JSON.stringify({ version: 2, editor: { vim: true } })],
    ["no editor object", JSON.stringify({ version: 1, editor: [] })],
    ["a value that is not an object", "true"],
  ])("uses the defaults for %s", (_case, stored) => {
    expect(parseSettings(stored)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("SETTING_DEFINITIONS", () => {
  it("lets a workspace set the four editor switches, the size limit, and front matter, and nothing else", () => {
    expect(
      SETTING_DEFINITIONS.filter((definition) => definition.isWorkspaceSettable).map(
        (definition) => `${definition.section}.${definition.key}`,
      ),
    ).toEqual([
      "editor.lineNumbers",
      "editor.wordWrap",
      "editor.minimap",
      "editor.vim",
      "files.maxOpenSizeMb",
      "files.frontMatter",
    ]);
  });

  it("declares each setting once, with a default its own validation accepts or null", () => {
    const ids = SETTING_DEFINITIONS.map((definition) => `${definition.section}.${definition.key}`);
    expect(new Set(ids).size).toBe(ids.length);
    for (const definition of SETTING_DEFINITIONS) {
      expect(definition.default === null || definition.isValid(definition.default)).toBe(true);
      expect(DEFAULT_SETTINGS[definition.section]).toHaveProperty(definition.key, definition.default);
    }
  });
});

describe("parseWorkspaceSettings", () => {
  it("keeps the valid fields a workspace may set", () => {
    const value = { editor: { wordWrap: false, vim: true }, files: { maxOpenSizeMb: 200, frontMatter: "hidden" } };

    expect(parseWorkspaceSettings(value)).toEqual(value);
  });

  it("ignores a field that fails its validation, keeping the others", () => {
    const value = { editor: { wordWrap: "no", vim: true }, files: { maxOpenSizeMb: 513, frontMatter: "raw" } };

    expect(parseWorkspaceSettings(value)).toEqual({ editor: { vim: true }, files: { frontMatter: "raw" } });
  });

  it("ignores settings a workspace may not set and unknown fields", () => {
    const value = {
      updates: { checkAtStartup: true },
      layout: { explorerWidth: 300 },
      editor: { fontSize: 14 },
      files: { __proto__: { maxOpenSizeMb: 20 } },
    };

    expect(parseWorkspaceSettings(value)).toEqual({});
  });

  it.each([undefined, null, [], "editor", { editor: [] }])("reads %j as no settings", (value) => {
    expect(parseWorkspaceSettings(value)).toEqual({});
  });
});

describe("resolveSettings", () => {
  it("gives Vista's settings when the workspace sets none", () => {
    expect(resolveSettings(DEFAULT_SETTINGS, undefined)).toBe(DEFAULT_SETTINGS);
    expect(resolveSettings(DEFAULT_SETTINGS, {})).toBe(DEFAULT_SETTINGS);
  });

  it("takes each field the workspace sets, and Vista's for every other", () => {
    const vista = { ...DEFAULT_SETTINGS, editor: { ...DEFAULT_SETTINGS.editor, minimap: true } };

    const resolved = resolveSettings(vista, { editor: { wordWrap: false }, files: { maxOpenSizeMb: 200 } });

    expect(resolved.editor).toEqual({ lineNumbers: true, wordWrap: false, minimap: true, vim: false });
    expect(resolved.files).toEqual({ maxOpenSizeMb: 200, frontMatter: "properties" });
    expect(resolved.updates).toBe(vista.updates);
  });
});

describe("withWorkspaceSetting", () => {
  it("sets a field, even to Vista's value", () => {
    expect(withWorkspaceSetting({}, "editor", "wordWrap", true)).toEqual({ editor: { wordWrap: true } });
  });

  it("removes a field, and its section once empty", () => {
    const settings = { editor: { wordWrap: false }, files: { maxOpenSizeMb: 20, frontMatter: "raw" as const } };

    expect(withWorkspaceSetting(settings, "editor", "wordWrap", undefined)).toEqual({ files: settings.files });
    expect(withWorkspaceSetting(settings, "files", "frontMatter", undefined)).toEqual({
      editor: settings.editor,
      files: { maxOpenSizeMb: 20 },
    });
  });
});

describe("isSetByWorkspace", () => {
  it("says whether the workspace sets a field", () => {
    const settings = { editor: { vim: false } };

    expect(isSetByWorkspace(settings, "editor", "vim")).toBe(true);
    expect(isSetByWorkspace(settings, "editor", "minimap")).toBe(false);
    expect(isSetByWorkspace(undefined, "files", "frontMatter")).toBe(false);
  });
});

describe("splitEditorChanges", () => {
  it("changes the workspace's value for a setting it sets, and Vista's for any other", () => {
    expect(splitEditorChanges({ editor: { wordWrap: false } }, { wordWrap: true, minimap: true })).toEqual({
      workspace: { editor: { wordWrap: true } },
      vista: { minimap: true },
    });
  });

  it("leaves the workspace's settings alone when it sets none of the changed ones", () => {
    const own = { files: { maxOpenSizeMb: 200 } };
    expect(splitEditorChanges(own, { vim: true })).toEqual({ workspace: null, vista: { vim: true } });
  });

  it("changes Vista's settings with no workspace open", () => {
    expect(splitEditorChanges(undefined, { lineNumbers: false })).toEqual({
      workspace: null,
      vista: { lineNumbers: false },
    });
  });
});

describe("writeWorkspaceSettings", () => {
  it("writes the fields the workspace sets", () => {
    expect(writeWorkspaceSettings(undefined, { editor: { wordWrap: false } })).toEqual({
      editor: { wordWrap: false },
    });
  });

  it("writes nothing when the workspace sets nothing and nothing else was stored", () => {
    expect(writeWorkspaceSettings(undefined, {})).toBeUndefined();
    expect(writeWorkspaceSettings({ editor: { wordWrap: false } }, {})).toBeUndefined();
  });

  it("keeps the fields it doesn't know, and values it can't read", () => {
    const stored = {
      editor: { wordWrap: false, fontSize: 14 },
      files: { maxOpenSizeMb: 2048 },
      search: { exclude: ["dist"] },
    };

    expect(writeWorkspaceSettings(stored, { files: { frontMatter: "hidden" } })).toEqual({
      editor: { fontSize: 14 },
      files: { maxOpenSizeMb: 2048, frontMatter: "hidden" },
      search: { exclude: ["dist"] },
    });
  });

  it("replaces a section that isn't an object when the workspace sets a field in it", () => {
    expect(writeWorkspaceSettings({ editor: 5 }, { editor: { vim: true } })).toEqual({ editor: { vim: true } });
    expect(writeWorkspaceSettings({ editor: 5 }, {})).toEqual({ editor: 5 });
  });

  it("replaces a value that isn't an object only when the workspace sets a field", () => {
    expect(writeWorkspaceSettings(5, { files: { maxOpenSizeMb: 20 } })).toEqual({ files: { maxOpenSizeMb: 20 } });
    expect(writeWorkspaceSettings(5, {})).toBe(5);
  });
});
