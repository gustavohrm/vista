import { describe, expect, it } from "vitest";

import { type Line, parseFrontMatter } from "./front-matter";

/** The lines of `text`, each with its offset, as if the text were the whole note. */
function linesOf(text: string): Line[] {
  let offset = 0;
  return text.split("\n").map((line) => {
    const result = { text: line, offset };
    offset += line.length + 1;
    return result;
  });
}

function parse(text: string): { key: string; values: string[] }[] | null {
  const entries = parseFrontMatter(linesOf(text));
  // Each value is the note's own text at its offset, which is what lets replace change it in place.
  const misplaced = (entries ?? [])
    .flatMap((entry) => entry.values)
    .filter((value) => text.slice(value.offset, value.offset + value.text.length) !== value.text);
  expect(misplaced).toEqual([]);
  return entries?.map((entry) => ({ key: entry.key, values: entry.values.map((value) => value.text) })) ?? null;
}

describe("parseFrontMatter", () => {
  it("reads a plain value", () => {
    expect(parse("title: Plan for today")).toEqual([{ key: "title", values: ["Plan for today"] }]);
  });

  it("reads quoted values without their quotes", () => {
    expect(parse(`a: "x: y"\nb: 'z'`)).toEqual([
      { key: "a", values: ["x: y"] },
      { key: "b", values: ["z"] },
    ]);
  });

  it("leaves a comment out of a plain value", () => {
    expect(parse("status: draft # for now")).toEqual([{ key: "status", values: ["draft"] }]);
  });

  it("reads a [a, b] list, quoted items too", () => {
    expect(parse(`tags: [work, "q4, late", 'x']`)).toEqual([{ key: "tags", values: ["work", "q4, late", "x"] }]);
  });

  it("reads a - item list on the lines below its key", () => {
    expect(parse("tags:\n  - work\n- q4\nnext: 1")).toEqual([
      { key: "tags", values: ["work", "q4"] },
      { key: "next", values: ["1"] },
    ]);
  });

  it("reads an empty value as no value", () => {
    expect(parse(`a:\nb: ""\nc: []`)).toEqual([
      { key: "a", values: [] },
      { key: "b", values: [] },
      { key: "c", values: [] },
    ]);
  });

  it("skips blank lines and comment lines", () => {
    expect(parse("# about\n\ntitle: Plan")).toEqual([{ key: "title", values: ["Plan"] }]);
  });

  it.each([
    ["a nested map", "author:\n  name: Ada"],
    ["block text", "summary: |\n  line"],
    ["folded text", "summary: >"],
    ["an inline map", "author: {name: Ada}"],
    ["a nested list", "tags: [a, [b]]"],
    ["an unclosed list", "tags: [a, b"],
    ["a double-quoted escape", 'title: "a\\"b"'],
    ["text after a closing quote", 'title: "a" b'],
    ["an unclosed quote", 'title: "a'],
    ["an anchor", "a: &x 1"],
    ["an alias", "a: *x"],
    ["a list item with no key above it", "- a"],
    ["a line that isn't a key", "just text"],
    ["a repeated key", "a: 1\na: 2"],
  ])("does not read %s", (_case, text) => {
    expect(parse(text)).toBeNull();
  });
});
