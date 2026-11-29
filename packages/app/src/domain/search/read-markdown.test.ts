import { describe, expect, it } from "vitest";

import { readMarkdown } from "./read-markdown";

function fields(text: string, name: string): { text: string; line: number; column: number }[] {
  const reading = readMarkdown({ path: "note.md", bytes: new TextEncoder().encode(text) });
  if (reading.kind !== "fields") {
    throw new Error("expected fields");
  }
  return reading.fields
    .filter((field) => field.name === name)
    .map((field) => {
      if (field.start?.kind !== "text" || !field.isReplaceable) {
        throw new Error(`expected a replaceable field with a text start: ${field.name}`);
      }
      return { text: field.text, line: field.start.line, column: field.start.column };
    });
}

const texts = (text: string, name: string) => fields(text, name).map((field) => field.text);

describe("readMarkdown headings", () => {
  it("reads an ATX heading's text from its first character", () => {
    expect(fields("intro\n\n##  Plan for today ##\n", "heading")).toEqual([
      { text: "Plan for today", line: 3, column: 5 },
    ]);
  });

  it("gives two identical headings their own starts", () => {
    expect(fields("# Notes\ntext\n# Notes\n", "heading")).toEqual([
      { text: "Notes", line: 1, column: 3 },
      { text: "Notes", line: 3, column: 3 },
    ]);
  });

  it("reads a setext heading across its paragraph's lines", () => {
    expect(fields("Plan\r\nfor today\r\n===\r\n", "heading")).toEqual([
      { text: "Plan\r\nfor today", line: 1, column: 1 },
    ]);
  });

  it("keeps a # that is part of the heading's text", () => {
    expect(texts("# Learning C#", "heading")).toEqual(["Learning C#"]);
  });

  it.each([
    ["a fenced code block", "```sh\n# comment\n```\n"],
    ["a tilde fence", "~~~\n# comment\n~~~\n"],
    ["indented code", "    # comment\n"],
    ["a list item before a dash line", "- item\n---\n"],
    ["a thematic break before a dash line", "***\n---\n"],
    ["a tag at a line's start", "#tag\n"],
    ["an empty heading", "#\n"],
  ])("reads no heading in %s", (_case, text) => {
    expect(fields(text, "heading")).toEqual([]);
  });

  it("reads headings again after a fence closes", () => {
    expect(texts("````\n```\n# no\n````\n# yes\n", "heading")).toEqual(["yes"]);
  });

  it("does not read the front matter's closing line as a setext underline", () => {
    expect(texts("---\ntitle: Plan\n---\n# Body\n", "heading")).toEqual(["Body"]);
  });

  it("reads a --- block that never closes as the note's own lines", () => {
    expect(texts("---\nPlan\n===\n", "heading")).toEqual(["Plan"]);
  });
});

describe("readMarkdown title", () => {
  it("is the first heading when there is no front matter", () => {
    expect(fields("text\n## First\n# Second\n", "title")).toEqual([{ text: "First", line: 2, column: 4 }]);
  });

  it("is absent when the note has no heading", () => {
    expect(fields("just text\n", "title")).toEqual([]);
  });
});

describe("readMarkdown front matter", () => {
  const note = "---\ntitle: Plan\ntags: [work, '#q4']\nstatus: draft\n---\n# Heading\nText #idea\n";

  it("takes the title from the front matter over the first heading", () => {
    expect(fields(note, "title")).toEqual([{ text: "Plan", line: 2, column: 8 }]);
  });

  it("reads the front matter's tags with the #tags in the text", () => {
    expect(fields(note, "tag")).toEqual([
      { text: "work", line: 3, column: 8 },
      { text: "q4", line: 3, column: 16 },
      { text: "idea", line: 7, column: 7 },
    ]);
  });

  it("reads each other key as a field by its own name", () => {
    expect(fields(note, "status")).toEqual([{ text: "draft", line: 4, column: 9 }]);
  });

  it("reads no field from a key named as a field every file has", () => {
    const reading = readMarkdown({
      path: "n.md",
      bytes: new TextEncoder().encode("---\nname: Alice\npath: x\ncontent: y\n---\n"),
    });
    if (reading.kind !== "fields") {
      throw new Error("expected fields");
    }
    expect(reading.fields.filter((field) => field.isReplaceable).map((field) => field.name)).toEqual(["content"]);
  });

  it("searches a front matter that doesn't parse as content only, and still reads the note", () => {
    const broken = "---\ntitle: Plan\nauthor:\n  name: Ada\n---\n# Heading\n";
    expect(texts(broken, "title")).toEqual(["Heading"]);
    expect(texts(broken, "author")).toEqual([]);
    expect(texts(broken, "content")[0]).toContain("name: Ada");
  });

  it("reads a note with no front matter", () => {
    expect(texts("# Heading\n", "title")).toEqual(["Heading"]);
  });

  it("reads front matter that closes with ...", () => {
    expect(texts("---\nstatus: done\n...\n", "status")).toEqual(["done"]);
  });
});

describe("readMarkdown tags", () => {
  it("reads each #tag by its name, starting after the #", () => {
    expect(fields("Met about #project/vista and #café-2026.\n", "tag")).toEqual([
      { text: "project/vista", line: 1, column: 12 },
      { text: "café-2026", line: 1, column: 31 },
    ]);
  });

  it.each([
    ["a number", "issue #12"],
    ["a # inside a word", "C#sharp"],
    ["a URL fragment", "see https://example.com/#anchor"],
    ["a code span", "run `#notatag` now"],
    ["a fenced code block", "```\n#notatag\n```"],
    ["a heading marker", "# Heading"],
    ["an indented code block", "text\n\n    #notatag\n"],
    ["an indented code block at the note's start", "\t#notatag\n"],
  ])("reads no tag in %s", (_case, text) => {
    expect(fields(text, "tag")).toEqual([]);
  });

  it.each([
    ["a list item nested with a tab", "- parent\n\t- child #todo\n"],
    ["a list item nested with spaces", "- parent\n    - child #todo\n"],
    ["a list item's indented paragraph", "- parent\n\n    more #todo\n"],
    ["a paragraph's indented continuation", "para\n    continued #todo\n"],
  ])("reads a tag in %s", (_case, text) => {
    expect(texts(text, "tag")).toEqual(["todo"]);
  });
});
