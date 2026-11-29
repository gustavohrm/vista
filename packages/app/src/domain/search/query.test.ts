import { describe, expect, it } from "vitest";

import { parseQuery, type ParseQueryOptions } from "./query";

/** 2026-03-18, 15:30 local time. */
const NOW = new Date(2026, 2, 18, 15, 30);
const local = (...parts: [number, number, number?]) => new Date(parts[0], parts[1], parts[2] ?? 1).getTime();

function parse(text: string, options: Partial<ParseQueryOptions> = {}) {
  return parseQuery(text, {
    isRegex: false,
    fieldNames: new Set(["title", "tag", "heading", "status"]),
    now: NOW,
    ...options,
  });
}

describe("parseQuery words and phrases", () => {
  it("reads words, phrases, and exclusions", () => {
    expect(parse('meeting "weekly plan" -draft -"old notes"').terms).toEqual([
      { text: "meeting", isPhrase: false, isExcluded: false },
      { text: "weekly plan", isPhrase: true, isExcluded: false },
      { text: "draft", isPhrase: false, isExcluded: true },
      { text: "old notes", isPhrase: true, isExcluded: true },
    ]);
  });

  it("reads a lone - as a word", () => {
    expect(parse("a - b").terms.map((term) => term.text)).toEqual(["a", "-", "b"]);
  });

  it("keeps accented text as typed, for matching to fold", () => {
    expect(parse("Programação").terms[0]?.text).toBe("Programação");
  });

  it("reads filters with no words", () => {
    const query = parse("type:md modified:today");
    expect(query.terms).toEqual([]);
    expect(query.filters).toHaveLength(2);
  });
});

describe("parseQuery filters", () => {
  it("splits values at commas and reads - as none of them", () => {
    expect(parse("in:work,notes/drafts -in:archive").filters).toEqual([
      { key: "in", values: ["work", "notes/drafts"], isExcluded: false },
      { key: "in", values: ["archive"], isExcluded: true },
    ]);
  });

  it("keeps a comma and spaces inside a quoted value", () => {
    expect(parse('title:"plans, 2026",x').filters).toEqual([
      { key: "field", field: "title", values: ["plans, 2026", "x"], isExcluded: false },
    ]);
  });

  it("reads a type by extension or kind name, without case or a dot", () => {
    expect(parse("type:.MD,Markdown").filters).toEqual([
      { key: "type", values: ["md", "markdown"], isExcluded: false },
    ]);
  });

  it("reads name: and path: as the file's own", () => {
    expect(parse("name:readme path:docs").filters).toEqual([
      { key: "name", values: ["readme"], isExcluded: false },
      { key: "path", values: ["docs"], isExcluded: false },
    ]);
  });

  it("reads a field the indexed files have, by any case", () => {
    expect(parse("TAG:work,ideas").filters).toEqual([
      { key: "field", field: "tag", values: ["work", "ideas"], isExcluded: false },
    ]);
  });

  it("lets a fixed key win over a field of the same name, and says field. reaches the field", () => {
    const query = parse("type:meeting field.type:meeting", { fieldNames: new Set(["type"]) });
    expect(query.filters).toEqual([
      { key: "type", values: ["meeting"], isExcluded: false },
      { key: "field", field: "type", values: ["meeting"], isExcluded: false },
    ]);
    expect(query.problems).toEqual([{ kind: "shadowed-field", key: "type" }]);
  });

  it("says a fixed key shadows a field whatever the field's case", () => {
    const query = parse("type:meeting", { fieldNames: new Set(["Type"]) });
    expect(query.problems).toEqual([{ kind: "shadowed-field", key: "type" }]);
  });

  it("searches an unknown key as text and says so", () => {
    const query = parse("colr:red");
    expect(query.terms).toEqual([{ text: "colr:red", isPhrase: false, isExcluded: false }]);
    expect(query.problems).toEqual([{ kind: "unknown-key", key: "colr" }]);
  });

  it("leaves out a filter whose value can't be read, rather than searching it as text", () => {
    const query = parse("meeting modified:soon");
    expect(query.terms).toEqual([{ text: "meeting", isPhrase: false, isExcluded: false }]);
    expect(query.filters).toEqual([]);
  });

  it("says a filter with no value takes one", () => {
    expect(parse("in: tag:").problems).toEqual([
      { kind: "unreadable-value", key: "in" },
      { kind: "unreadable-value", key: "tag" },
    ]);
  });
});

describe("parseQuery dates", () => {
  const ranges = (text: string) => {
    const [filter] = parse(text).filters;
    return filter && "ranges" in filter ? filter.ranges : null;
  };

  it("reads today from local midnight", () => {
    expect(ranges("modified:today")).toEqual([{ from: local(2026, 2, 18) }]);
  });

  it("reads <7d as within the last 7 days, and >7d as longer ago", () => {
    const sevenDaysAgo = NOW.getTime() - 7 * 24 * 60 * 60 * 1000;
    expect(ranges("modified:<7d")).toEqual([{ from: sevenDaysAgo }]);
    expect(ranges("modified:>7d")).toEqual([{ to: sevenDaysAgo }]);
  });

  it("reads weeks and years", () => {
    expect(ranges("created:<2w")).toEqual([{ from: NOW.getTime() - 14 * 24 * 60 * 60 * 1000 }]);
    expect(ranges("created:<1y")).toEqual([{ from: NOW.getTime() - 365 * 24 * 60 * 60 * 1000 }]);
  });

  it("reads a year, a month, and a day as the span they cover", () => {
    expect(ranges("modified:2026,2026-03,2026-03-15")).toEqual([
      { from: local(2026, 0, 1), to: local(2027, 0, 1) },
      { from: local(2026, 2, 1), to: local(2026, 3, 1) },
      { from: local(2026, 2, 15), to: local(2026, 2, 16) },
    ]);
  });

  it("reads > a date as after it ends and < a date as before it begins", () => {
    expect(ranges("modified:>2026-01-15")).toEqual([{ from: local(2026, 0, 16) }]);
    expect(ranges("modified:<2026-01")).toEqual([{ to: local(2026, 0, 1) }]);
  });

  it.each(["soon", "7d", "2026-02-30", "2026-13", "<7x"])(
    "says modified:%s can't be read and leaves it out",
    (value) => {
      const query = parse(`modified:${value}`);
      expect(query.filters).toEqual([]);
      expect(query.problems).toEqual([{ kind: "unreadable-value", key: "modified" }]);
    },
  );
});

describe("parseQuery sizes", () => {
  it("reads sizes in units of 1,024, and a bare number as bytes", () => {
    expect(parse("size:>1mb,<10KB,<500,>1.5gb").filters).toEqual([
      {
        key: "size",
        ranges: [{ above: 1024 ** 2 }, { below: 10 * 1024 }, { below: 500 }, { above: 1.5 * 1024 ** 3 }],
        isExcluded: false,
      },
    ]);
  });

  it("says a size with no < or > can't be read", () => {
    expect(parse("size:1mb").problems).toEqual([{ kind: "unreadable-value", key: "size" }]);
  });
});

describe("parseQuery regular expressions", () => {
  it("makes all the text that isn't a filter one pattern, as typed", () => {
    const query = parse("fo+  bar type:md (x|y)", { isRegex: true });
    expect(query.pattern).toBe("fo+  bar (x|y)");
    expect(query.terms).toEqual([]);
    expect(query.filters).toEqual([{ key: "type", values: ["md"], isExcluded: false }]);
  });

  it("keeps the spaces at either end of the pattern, but not those beside a filter taken out", () => {
    expect(parse(" foo ", { isRegex: true }).pattern).toBe(" foo ");
    expect(parse("type:md foo  type:txt", { isRegex: true }).pattern).toBe("foo");
  });

  it("reads in\\: as a literal in: in the pattern", () => {
    const query = parse("in\\:\\d+", { isRegex: true });
    expect(query.pattern).toBe("in:\\d+");
    expect(query.filters).toEqual([]);
  });

  it("has no pattern when the query is only filters", () => {
    expect(parse("type:md", { isRegex: true }).pattern).toBeNull();
  });

  it("reads in\\: as a literal in: among words too", () => {
    expect(parse("in\\:work").terms).toEqual([{ text: "in:work", isPhrase: false, isExcluded: false }]);
  });
});
