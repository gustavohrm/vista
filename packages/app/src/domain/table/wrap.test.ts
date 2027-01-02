import { describe, expect, it } from "vitest";

import { wrappedLineCount } from "./wrap";

// Every character 10px wide.
const measure = (text: string) => text.length * 10;

describe("wrappedLineCount", () => {
  it("fits words on a line until the next one would cross the width", () => {
    expect(wrappedLineCount("aa bb cc", { width: 50, measure })).toBe(2);
    expect(wrappedLineCount("aa bb", { width: 50, measure })).toBe(1);
  });

  it("starts a line at each line break, an empty value taking one", () => {
    expect(wrappedLineCount("a\nb\r\nc", { width: 50, measure })).toBe(3);
    expect(wrappedLineCount("", { width: 50, measure })).toBe(1);
  });

  it("breaks a word wider than the line across lines", () => {
    expect(wrappedLineCount("abcdefghijkl", { width: 50, measure })).toBe(3);
  });
});
