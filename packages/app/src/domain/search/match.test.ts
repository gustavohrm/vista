import { describe, expect, it } from "vitest";

import { foldText, originalSpan } from "./fold";
import { MAX_RESULT_MATCHES, searchFiles, type FileResult, type MatchOptions, type SearchFolder } from "./match";
import { parseQuery } from "./query";
import { readCsv } from "./read-csv";
import { readMarkdown } from "./read-markdown";
import { readText } from "./readers";
import type { IndexedFile } from "./search-index";

const NOW = new Date(2026, 2, 18, 12);
const DAY = 24 * 60 * 60 * 1000;
const FOLDERS: SearchFolder[] = [
  { id: "w", name: "Work" },
  { id: "p", name: "Personal" },
];

function file(path: string, text: string, extra: Partial<IndexedFile> = {}): IndexedFile {
  const bytes = new TextEncoder().encode(text);
  const reader = path.endsWith(".md") ? readMarkdown : path.endsWith(".csv") ? readCsv : readText;
  const reading = reader({ path, bytes });
  if (reading.kind !== "fields") {
    throw new Error("Expected text.");
  }
  return {
    folderId: "w",
    path,
    size: bytes.length,
    modifiedAt: NOW.getTime(),
    createdAt: null,
    fields: reading.fields,
    isReadOnly: reading.isReadOnly,
    ...extra,
  };
}

function search(files: IndexedFile[], text: string, options: Partial<MatchOptions & { isRegex: boolean }> = {}) {
  const fieldNames = new Set(files.flatMap((each) => each.fields.map((field) => field.name)));
  fieldNames.delete("name");
  fieldNames.delete("path");
  const query = parseQuery(text, { isRegex: options.isRegex ?? false, fieldNames, now: NOW });
  return searchFiles(files, query, {
    isMatchCase: options.isMatchCase ?? false,
    isWholeWord: options.isWholeWord ?? false,
    folders: FOLDERS,
  });
}

function results(outcome: ReturnType<typeof search>): FileResult[] {
  if (outcome.kind !== "results") {
    throw new Error(`Expected results, got ${outcome.kind}.`);
  }
  return outcome.files;
}

const paths = (outcome: ReturnType<typeof search>) => results(outcome).map((result) => result.path);

describe("foldText", () => {
  it("takes accents and case out, keeping offsets", () => {
    expect(foldText("Programação", false)).toEqual({ text: "programacao", spans: null });
    expect(foldText("Ação", true).text).toBe("Acao");
  });

  it("maps a folded span back when folding changed the length", () => {
    // `e` followed by a combining acute accent folds to `e` alone.
    const folded = foldText("café bar", false);
    expect(folded.text).toBe("cafe bar");
    expect(originalSpan(folded, 5, 8)).toEqual({ from: 6, to: 9 });
    expect(originalSpan(folded, 0, 4)).toEqual({ from: 0, to: 5 });
  });

  it("keeps a Hangul syllable one character, so a syllable doesn't match its first letters", () => {
    expect(foldText("한국", false)).toEqual({ text: "한국", spans: null });
    expect(paths(search([file("k.md", "한국")], "하"))).toEqual([]);
  });

  it("folds a final sigma as the sigma a capital lowercases to", () => {
    expect(paths(search([file("g.md", "ΛΌΓΟΣ")], "λόγος"))).toEqual(["g.md"]);
  });
});

describe("searchFiles words and phrases", () => {
  const files = [
    file("meeting.md", "# Weekly meeting\n\nThe notes from today."),
    file("other.md", "Meeting without them."),
    file("draft.md", "meeting notes, draft"),
  ];

  it("finds files with every word, in any field and any order", () => {
    expect(paths(search(files, "notes meeting"))).toEqual(expect.arrayContaining(["meeting.md", "draft.md"]));
    expect(paths(search(files, "notes meeting"))).toHaveLength(2);
  });

  it("finds a phrase only as the words together", () => {
    expect(paths(search(files, '"meeting notes"'))).toEqual(["draft.md"]);
  });

  it("leaves out files with an excluded word", () => {
    expect(paths(search(files, "meeting -draft")).toSorted()).toEqual(["meeting.md", "other.md"]);
  });

  it("ignores case and accents by default", () => {
    expect(paths(search([file("a.txt", "Programação")], "programacao"))).toEqual(["a.txt"]);
  });

  it("counts case with Match case, still ignoring accents", () => {
    const accented = [file("a.txt", "Programação")];
    expect(paths(search(accented, "programacao", { isMatchCase: true }))).toEqual([]);
    expect(paths(search(accented, "Programacao", { isMatchCase: true }))).toEqual(["a.txt"]);
  });

  it("finds only whole words with Whole word, across scripts", () => {
    const text = [file("a.txt", "cat catalog ação")];
    expect(results(search(text, "cat", { isWholeWord: true }))[0]?.matches).toHaveLength(1);
    expect(paths(search(text, "aç", { isWholeWord: true }))).toEqual([]);
  });

  it("lists filters with no words as every file they match", () => {
    expect(paths(search(files, "type:md")).toSorted()).toEqual(["draft.md", "meeting.md", "other.md"]);
  });
});

describe("searchFiles matches", () => {
  it("locates a match at its line and column, with its line around it", () => {
    const [result] = results(search([file("a.txt", "first\nsecond line has plan here")], "plan"));
    expect(result?.matches).toEqual([
      {
        field: "content",
        location: { kind: "text", line: 2, column: 17 },
        offset: 22,
        length: 4,
        isReplaceable: true,
        isWholeWord: true,
        preview: { text: "second line has plan here", from: 16, to: 20, isTrimmed: false },
      },
    ]);
  });

  it("trims a long line to the whole words in about 24 characters before the match", () => {
    const [result] = results(search([file("a.txt", `${"garden ".repeat(10)}plan`)], "plan"));
    expect(result?.matches[0]?.preview).toMatchObject({ text: "garden garden garden plan", isTrimmed: true });
  });

  it("cuts a single word longer than the room before the match inside it", () => {
    const [result] = results(search([file("a.txt", `${"x".repeat(50)}plan`)], "plan"));
    expect(result?.matches[0]?.preview).toMatchObject({ from: 24, to: 28, isTrimmed: true });
  });

  it("lists a heading's word once, under its heading, not again in the content", () => {
    const [result] = results(search([file("a.md", "---\ntitle: Plan\n---\n## Goals\n\nGoals matter.")], "goals"));
    expect(result?.matches.map((match) => [match.field, match.location])).toEqual([
      ["heading", { kind: "text", line: 4, column: 4 }],
      ["content", { kind: "text", line: 6, column: 1 }],
    ]);
  });

  it("keeps a CSV header's match replaceable through the content it is also in", () => {
    const [result] = results(search([file("t.csv", "name,date\n1,2")], "date"));
    expect(result?.matches.map((match) => [match.field, match.isReplaceable])).toEqual([["header", true]]);
  });

  it("opens a match in a header cell with an escaped quote at the cell's start", () => {
    const [result] = results(search([file("t.csv", '"a""b",c\n1,2')], "b"));
    expect(result?.matches.map((match) => [match.field, match.location])).toEqual([
      ["header", { kind: "text", line: 1, column: 2 }],
      ["content", { kind: "text", line: 1, column: 5 }],
    ]);
  });

  it("doesn't take a front-matter key named Name for the file's name", () => {
    expect(paths(search([file("a.md", "---\nName: meeting\n---\n")], "name:meeting"))).toEqual([]);
  });

  it("lists the file's name match first, with no location", () => {
    const [result] = results(search([file("plans/plan.txt", "a plan")], "plan"));
    expect(result?.matches.map((match) => [match.field, match.location])).toEqual([
      ["name", null],
      ["content", { kind: "text", line: 1, column: 3 }],
    ]);
  });

  it("lists a word in the file's folders under Path only when nothing else in the file matches", () => {
    const [found] = results(search([file("garden/beds.txt", "the garden gate")], "garden"));
    expect(found?.matches.map((match) => match.field)).toEqual(["content"]);
    const [only] = results(search([file("garden/beds.txt", "tomatoes")], "garden"));
    expect(only?.matches.map((match) => [match.field, match.location])).toEqual([["path", null]]);
  });

  it("lists a path: filter's match even when the file matches elsewhere", () => {
    const [result] = results(search([file("garden/beds.txt", "the garden gate")], "gate path:garden"));
    expect(result?.matches.map((match) => match.field)).toEqual(["path", "content"]);
  });

  it("leaves out a word in the file's folders when a field's filter matches elsewhere in the file", () => {
    const [result] = results(search([file("garden/beds.txt", "the gate")], "garden content:gate"));
    expect(result?.matches.map((match) => match.field)).toEqual(["content"]);
  });

  it("lists a word in the file's name once, under Name, not again under Path", () => {
    const [result] = results(search([file("notes/todo.md", "")], "todo"));
    expect(result?.matches.map((match) => [match.field, match.offset])).toEqual([["name", 0]]);
    expect(paths(search([file("notes/todo.md", "")], "path:todo"))).toEqual(["notes/todo.md"]);
  });

  it(`stops at ${MAX_RESULT_MATCHES.toLocaleString("en")} matches and says so`, () => {
    const many = Array.from({ length: 3 }, (_, number) => file(`n${number}.txt`, "a ".repeat(4_000)));
    const outcome = search(many, "a");
    expect(outcome).toMatchObject({ kind: "results", matchCount: MAX_RESULT_MATCHES, isTruncated: true });
  });

  it(`doesn't say it stopped when exactly ${MAX_RESULT_MATCHES.toLocaleString("en")} matches were found`, () => {
    const files = [file("full.txt", "a ".repeat(MAX_RESULT_MATCHES)), file("other.txt", "b")];
    const outcome = search(files, "a");
    expect(outcome).toMatchObject({ kind: "results", matchCount: MAX_RESULT_MATCHES, isTruncated: false });
  });
});

describe("searchFiles relevance", () => {
  it("ranks a title match above many body matches", () => {
    const files = [file("body.md", "roadmap ".repeat(50)), file("titled.md", "# Roadmap\n\nnothing else")];
    expect(paths(search(files, "roadmap"))).toEqual(["titled.md", "body.md"]);
  });

  it("ranks a whole word above a part of a word", () => {
    const files = [file("part.txt", "planning"), file("whole.txt", "the plan")];
    expect(paths(search(files, "plan"))).toEqual(["whole.txt", "part.txt"]);
  });

  it("weighs heading and tag above other fields, above content", () => {
    const files = [
      file("content.md", "x\n\nfocus"),
      file("status.md", "---\nstatus: focus\n---\n"),
      file("tag.md", "x #focus"),
    ];
    expect(paths(search(files, "focus"))).toEqual(["tag.md", "status.md", "content.md"]);
  });
});

describe("searchFiles regular expressions", () => {
  it("matches one line at a time, so a match never crosses a line break", () => {
    const [result] = results(search([file("x", "ab\ncd")], "b.c|a.", { isRegex: true }));
    expect(result?.matches.map((match) => [match.field, match.offset])).toEqual([["content", 0]]);
  });

  it("starts each file's lines afresh after showing another file's match", () => {
    const files = [file("one.txt", "hit\nx"), file("two.txt", "ab\ncd")];
    expect(paths(search(files, "hit|b\\sc", { isRegex: true }))).toEqual(["one.txt"]);
  });

  it("says a pattern that isn't valid and searches nothing", () => {
    expect(search([file("a.txt", "a")], "(", { isRegex: true })).toEqual({ kind: "invalid-regex" });
  });

  it("keeps filters beside the pattern", () => {
    const files = [file("a.md", "x1"), file("a.txt", "x2")];
    expect(paths(search(files, "x\\d type:md", { isRegex: true }))).toEqual(["a.md"]);
  });
});

describe("searchFiles filters", () => {
  const files = [
    file("plan.md", "a", { folderId: "w", size: 100, modifiedAt: NOW.getTime() - 2 * DAY, createdAt: 5 }),
    file("drafts/plan.txt", "a", { folderId: "w", size: 5_000, modifiedAt: NOW.getTime() - 40 * DAY }),
    file("drafts/old.csv", "a", { folderId: "p", size: 10, modifiedAt: NOW.getTime() - 400 * DAY }),
  ];

  it.each([
    ["in:work", ["drafts/plan.txt", "plan.md"]],
    ["in:personal/drafts", ["drafts/old.csv"]],
    ["-in:work", ["drafts/old.csv"]],
    ["in:nowhere", []],
    ["type:md,csv", ["drafts/old.csv", "plan.md"]],
    ["type:markdown", ["plan.md"]],
    ["modified:<7d", ["plan.md"]],
    ["modified:>30d", ["drafts/old.csv", "drafts/plan.txt"]],
    ["size:>1kb", ["drafts/plan.txt"]],
    ["name:plan", ["drafts/plan.txt", "plan.md"]],
    ["path:drafts -name:old", ["drafts/plan.txt"]],
    ["created:<100y", ["plan.md"]],
    ["-created:<1d", ["plan.md"]],
  ])("%s", (query, expected) => {
    expect(paths(search(files, query)).toSorted()).toEqual(expected);
  });

  it("reads a directory path that only one folder has", () => {
    const shared = [...files, file("notes/a.txt", "a", { folderId: "p" })];
    expect(paths(search(shared, "in:notes"))).toEqual(["notes/a.txt"]);
    expect(paths(search(shared, "in:drafts"))).toEqual([]);
  });

  it("matches a field filter's text only in that field", () => {
    const tagged = [file("a.md", "# Work log\n\n#ideas"), file("b.md", "#work")];
    expect(paths(search(tagged, "tag:work"))).toEqual(["b.md"]);
    expect(paths(search(tagged, "title:work"))).toEqual(["a.md"]);
  });

  it("matches a field filter in every file whatever its key's case", () => {
    const keyed = [file("a.md", "---\nStatus: done\n---\n"), file("b.md", "---\nstatus: done\n---\n")];
    expect(paths(search(keyed, "status:done")).toSorted()).toEqual(["a.md", "b.md"]);
  });
});
