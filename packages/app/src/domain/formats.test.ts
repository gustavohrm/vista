import { describe, expect, it } from "vitest";

import { FORMATS, getFormat } from "./formats";

describe("FORMATS", () => {
  it("declares Markdown, CSV, and plain text, and no other format", () => {
    expect(FORMATS.map((format) => format.id)).toEqual(["markdown", "csv", "text"]);
  });

  it("gives each extension to one format, in lowercase without a dot", () => {
    const extensions = FORMATS.flatMap((format) => format.extensions);
    expect(new Set(extensions).size).toBe(extensions.length);
    for (const extension of extensions) {
      expect(extension).toMatch(/^[a-z0-9]+$/);
    }
  });

  it.each(FORMATS.map((format) => [format.id, format] as const))("loads a search reader for %s", async (_, format) => {
    expect(await format.loadReader()).toBeTypeOf("function");
  });

  it("opens a format with an enriched view in it, and one without in the raw view", () => {
    for (const { viewer } of FORMATS) {
      expect(viewer.defaultMode).toBe(viewer.enriched === undefined ? "raw" : "enriched");
      expect(viewer.isEnrichedEditable).toBe(viewer.enriched !== undefined);
    }
  });
});

describe("getFormat", () => {
  it.each([
    ["md", "markdown"],
    ["markdown", "markdown"],
    ["MD", "markdown"],
    ["csv", "csv"],
    ["txt", "text"],
  ])("finds the format of .%s", (extension, id) => {
    expect(getFormat(extension)?.id).toBe(id);
  });

  it.each(["json", "png", "", "constructor"])("finds no format for %j", (extension) => {
    expect(getFormat(extension)).toBeNull();
  });
});
