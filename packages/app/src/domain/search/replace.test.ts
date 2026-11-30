import { describe, expect, it } from "vitest";

import { searchFiles, type FieldMatch } from "./match";
import { parseQuery } from "./query";
import { readCsv } from "./read-csv";
import { readMarkdown } from "./read-markdown";
import { readText } from "./readers";
import { createReplacer, expandReplacement, replaceInText, type ReplaceSpec } from "./replace";
import type { IndexedFile } from "./search-index";

function indexed(path: string, text: string): IndexedFile {
  const bytes = new TextEncoder().encode(text);
  const reader = path.endsWith(".md") ? readMarkdown : path.endsWith(".csv") ? readCsv : readText;
  const reading = reader({ path, bytes });
  if (reading.kind !== "fields") {
    throw new Error("Expected text.");
  }
  return { folderId: "w", path, size: bytes.length, modifiedAt: 0, createdAt: null, ...reading };
}

/** Searches one file and replaces what it found, as Replace All does. */
function replace(
  path: string,
  text: string,
  query: string,
  replacement: string,
  options: { isRegex?: boolean; isMatchCase?: boolean; isWholeWord?: boolean } = {},
) {
  const isRegex = options.isRegex ?? false;
  const file = indexed(path, text);
  const fieldNames = new Set(file.fields.filter((field) => field.start !== null).map((field) => field.name));
  const parsed = parseQuery(query, { isRegex, fieldNames, now: new Date(0) });
  const spec: ReplaceSpec = {
    replacement,
    pattern: parsed.pattern,
    isMatchCase: options.isMatchCase ?? false,
    isWholeWord: options.isWholeWord ?? false,
  };
  const outcome = searchFiles([file], parsed, { ...spec, folders: [{ id: "w", name: "Work" }] });
  const matches: FieldMatch[] = outcome.kind === "results" ? (outcome.files[0]?.matches ?? []) : [];
  return replaceInText(text, matches, createReplacer(spec));
}

describe("replaceInText", () => {
  it("replaces each match in the file's text, keeping its line breaks", () => {
    expect(replace("a.txt", "one cat\r\ntwo cats\rcat\n", "cat", "dog")).toEqual({
      text: "one dog\r\ntwo dogs\rdog\n",
      count: 3,
    });
  });

  it("replaces a word found in a heading and the body once, through the file's text", () => {
    expect(replace("a.md", "# Plan\n\nThe plan is set.\n", "plan", "Idea")).toEqual({
      text: "# Idea\n\nThe Idea is set.\n",
      count: 2,
    });
  });

  it("leaves matches in fields that aren't the file's text, such as its name", () => {
    expect(replace("plan.txt", "no match here", "plan", "x")).toEqual({ text: "no match here", count: 0 });
  });

  it("replaces a front-matter tag where the file writes it", () => {
    expect(replace("a.md", "---\ntags: [draft]\n---\nA draft.\n", "draft", "final")).toEqual({
      text: "---\ntags: [final]\n---\nA final.\n",
      count: 2,
    });
  });

  it("replaces a CSV header cell through the file's content", () => {
    expect(replace("a.csv", "name,city\nAna,Recife\n", "city", "town").text).toBe("name,town\nAna,Recife\n");
  });

  it("matches accented text without case, as the search does", () => {
    expect(replace("a.txt", "Café and CAFE", "cafe", "tea").text).toBe("tea and tea");
  });

  it("takes a literal replacement as typed, without groups", () => {
    expect(replace("a.txt", "cost", "cost", "$1 \\n").text).toBe("$1 \\n");
  });

  it("expands groups and the whole match with a regular expression", () => {
    expect(
      replace("a.txt", "2026-03-18\n1999-12-31", "(\\d+)-(\\d+)-(\\d+)", "$3/$2/$1 ($&)", { isRegex: true }).text,
    ).toBe("18/03/2026 (2026-03-18)\n31/12/1999 (1999-12-31)");
  });

  it("reads escapes in a regular expression's replacement", () => {
    expect(replace("a.txt", "a,b", ",", "\\n\\t\\\\", { isRegex: true }).text).toBe("a\n\t\\b");
  });

  it("keeps whole word and case with a regular expression", () => {
    expect(
      replace("a.txt", "Cat cat cats", "(c)at", "$1ow", { isRegex: true, isMatchCase: true, isWholeWord: true }).text,
    ).toBe("Cat cow cats");
  });

  it("leaves a match whose text moved since the search", () => {
    const file = indexed("a.txt", "one cat");
    const parsed = parseQuery("cat", { isRegex: false, fieldNames: new Set(), now: new Date(0) });
    const outcome = searchFiles([file], parsed, { isMatchCase: false, isWholeWord: false, folders: [] });
    const matches = outcome.kind === "results" ? outcome.files[0]!.matches : [];
    expect(replaceInText("a cat", matches, () => "dog")).toEqual({ text: "a cat", count: 0 });
  });
});

describe("expandReplacement", () => {
  it("reads $$ as a dollar sign and an absent group as empty", () => {
    expect(expandReplacement("$$1 [$2]", ["ab", "a", undefined])).toBe("$1 []");
  });

  it("reads $12 as group 1 then 2 when there is no group 12", () => {
    expect(expandReplacement("$12", ["ab", "a"])).toBe("a2");
  });

  it("keeps a group number the pattern doesn't have as typed", () => {
    expect(expandReplacement("$3", ["ab"])).toBe("$3");
  });
});
