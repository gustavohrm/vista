import { describe, expect, it } from "vitest";

import { readCsv } from "./read-csv";

function headers(text: string): { text: string; start: unknown }[] {
  const reading = readCsv({ path: "a.csv", bytes: new TextEncoder().encode(text) });
  if (reading.kind !== "fields") {
    throw new Error("expected fields");
  }
  const cells = reading.fields.filter((field) => field.name === "header");
  expect(cells.every((field) => !field.isReplaceable)).toBe(true);
  return cells.map((field) => ({ text: field.text, start: field.start }));
}

const at = (line: number, column: number) => ({ kind: "text", line, column });

describe("readCsv", () => {
  it("gives each cell of the first record as a header that isn't replaceable, at its start", () => {
    expect(headers("Name,Age\nAda,36\n")).toEqual([
      { text: "Name", start: at(1, 1) },
      { text: "Age", start: at(1, 6) },
    ]);
  });

  it("reads a quoted cell without its quotes, starting at its value's first character", () => {
    expect(headers('"Full, name","Say ""hi"""\n')).toEqual([
      { text: "Full, name", start: at(1, 2) },
      { text: 'Say "hi"', start: at(1, 15) },
    ]);
  });

  it("reads a quoted cell across a line break", () => {
    expect(headers('"a\nb",c\n1,2')).toEqual([
      { text: "a\nb", start: at(1, 2) },
      { text: "c", start: at(2, 4) },
    ]);
  });

  it("uses the delimiter the file is read with", () => {
    expect(headers("Name;Age\nAda;36").map((cell) => cell.text)).toEqual(["Name", "Age"]);
  });

  it("leaves out empty cells", () => {
    expect(headers("a,,b").map((cell) => cell.text)).toEqual(["a", "b"]);
  });

  it("gives an empty file no header", () => {
    expect(headers("")).toEqual([]);
  });

  it("reads only the first record", () => {
    expect(headers("a\r\nb\r\n").map((cell) => cell.text)).toEqual(["a"]);
  });
});
