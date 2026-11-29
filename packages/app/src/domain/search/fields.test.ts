import { describe, expect, it } from "vitest";

import { createTextLocator, fileFields, locateMatch } from "./fields";

describe("createTextLocator", () => {
  it.each(["\n", "\r\n", "\r"])("counts %j as one line break", (lineBreak) => {
    const text = `a${lineBreak}b`;
    expect(createTextLocator(text)(text.indexOf("b"))).toEqual({ kind: "text", line: 2, column: 1 });
  });

  it("counts columns from 1 on each line", () => {
    expect(createTextLocator("ab\ncde")(5)).toEqual({ kind: "text", line: 2, column: 3 });
  });
});

describe("locateMatch", () => {
  const start = { kind: "text", line: 4, column: 3 } as const;

  it("adds the offset to the column when the match is on the field's first line", () => {
    expect(locateMatch(start, "Plan for today", 9)).toEqual({ kind: "text", line: 4, column: 12 });
  });

  it("adds a line and starts the column again at 1 for each line break before the match", () => {
    expect(locateMatch(start, "Plan\nfor\r\ntoday", 12)).toEqual({ kind: "text", line: 6, column: 3 });
  });

  it("keeps a start of another kind as it is", () => {
    expect(locateMatch({ kind: "page", page: 3 }, "a\nb", 2)).toEqual({ kind: "page", page: 3 });
  });
});

describe("fileFields", () => {
  it("gives the name and path, neither in the file nor replaceable", () => {
    expect(fileFields("notes/2026/plan.md")).toEqual([
      { name: "name", text: "plan.md", start: null, isReplaceable: false },
      { name: "path", text: "notes/2026/plan.md", start: null, isReplaceable: false },
    ]);
  });
});
