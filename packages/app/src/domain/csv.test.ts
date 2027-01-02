import Papa from "papaparse";
import { describe, expect, it, vi } from "vitest";

import { fitsTable, MAX_TABLE_CELLS, parseCsv, serializeCsv } from "./csv";
import { moveColumns, sortRows } from "./table/edits";

describe("parseCsv", () => {
  it("does not read the final line break as an empty last record", () => {
    expect(parseCsv("Name,Age\nAda,36\n").rows).toEqual([
      ["Name", "Age"],
      ["Ada", "36"],
    ]);
  });

  it("keeps a blank line that is not the final line break", () => {
    expect(parseCsv("a\n\n").rows).toEqual([["a"], [""]]);
  });

  it("reads an empty file as one empty cell", () => {
    expect(parseCsv("").rows).toEqual([[""]]);
  });
});

describe("serializeCsv", () => {
  it.each(["Name,Age\nAda,36\n", "Name,Age\r\nAda,36\r\n", "Name,Age\nAda,36"])(
    "writes %j back as it was",
    (content) => {
      const document = parseCsv(content);
      expect(serializeCsv(document.rows, document)).toBe(content);
    },
  );
});

describe("serializeCsv round trips", () => {
  it("keeps an empty last record of a one-column file with no final line break", () => {
    const document = parseCsv("Name");
    const text = serializeCsv([["Name"], [""]], document);
    expect(parseCsv(text).rows).toEqual([["Name"], [""]]);
  });

  it.each([
    ["a;b;c\n1;2;3\n4;5;6\n", ";"],
    ["a\tb\n1\t2", "\t"],
    ["a|b\n1|2", "|"],
  ])("writes %j back with the delimiter it was read with", (content, delimiter) => {
    const document = parseCsv(content);
    expect(document.rows[0]).toHaveLength(content.split("\n")[0]!.split(delimiter).length);
    expect(serializeCsv(document.rows, document)).toBe(content);
  });
});

describe("table edits round trip", () => {
  const content = 'Name,Note\r\n"Lovelace, Ada","said ""hi"""\r\nBabbage,"two\r\nlines"\r\n';

  it("writes a sorted table back with its quotes and line breaks", () => {
    const document = parseCsv(content);
    const { rows } = sortRows(document.rows, {
      column: 0,
      direction: "ascending",
      compareText: (a, b) => a.localeCompare(b),
      decimalComma: false,
    });
    const text = serializeCsv(rows, document);

    expect(text).toBe('Name,Note\r\nBabbage,"two\r\nlines"\r\n"Lovelace, Ada","said ""hi"""\r\n');
    expect(parseCsv(text).rows).toEqual(rows);
  });

  it("writes a table with moved columns back as it reads", () => {
    const document = parseCsv(content);
    const { rows } = moveColumns(document.rows, { indexes: [1], to: 0 });
    const text = serializeCsv(rows, document);

    expect(text).toBe('Note,Name\r\n"said ""hi""","Lovelace, Ada"\r\n"two\r\nlines",Babbage\r\n');
    expect(parseCsv(text).rows).toEqual(rows);
  });
});

/** A CSV of `records` records, the header included, of `columns` short cells each. */
function csvOf(records: number, columns: number, newline = "\n"): string {
  return Array.from({ length: records }, (_, r) =>
    Array.from({ length: columns }, (_, c) => `${r}.${c}`).join(","),
  ).join(newline);
}

describe("fitsTable", () => {
  it("fits a file of exactly the cell limit", () => {
    expect(fitsTable(csvOf(MAX_TABLE_CELLS / 10, 10))).toBe(true);
  });

  it("does not fit a file one record over the cell limit", () => {
    expect(fitsTable(csvOf(MAX_TABLE_CELLS / 10 + 1, 10))).toBe(false);
  });

  it("counts records by the file's own line break", () => {
    expect(fitsTable(csvOf(MAX_TABLE_CELLS / 10 + 1, 10, "\r\n"))).toBe(false);
    expect(fitsTable(csvOf(MAX_TABLE_CELLS / 20, 20, "\r"))).toBe(true);
  });

  it("counts the widest record, which every row of the table takes", () => {
    const wide = Array.from({ length: MAX_TABLE_CELLS / 100 + 1 }, (_, c) => `${c}`).join(",");
    expect(fitsTable(["Name", ...Array.from({ length: 99 }, () => wide)].join("\n"))).toBe(false);
  });

  it("does not count a line break inside a quoted cell as a record", () => {
    const quoted = Array.from({ length: MAX_TABLE_CELLS }, () => '"a\nb"').join("\n");
    expect(fitsTable(quoted)).toBe(true);
  });

  it("fits an empty file", () => {
    expect(fitsTable("")).toBe(true);
  });

  it("parses a text once however many times it is asked about, and a changed one again", () => {
    const parse = vi.spyOn(Papa, "parse");
    const small = csvOf(3, 3);
    const large = csvOf(MAX_TABLE_CELLS / 10 + 1, 10);
    expect([fitsTable(small), fitsTable(small), fitsTable(small)]).toEqual([true, true, true]);
    expect(parse).toHaveBeenCalledTimes(1);
    expect([fitsTable(large), fitsTable(large)]).toEqual([false, false]);
    expect(parse).toHaveBeenCalledTimes(2);
    expect(fitsTable(small)).toBe(true);
    parse.mockRestore();
  });
});
