import { describe, expect, it } from "vitest";

import { loadSearchReader, readText } from "./readers";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("loadSearchReader", () => {
  it.each(["a.md", "a.markdown", "a.csv", "a.txt", "A.MD"])("has a reader for %s", async (path) => {
    expect(await loadSearchReader(path)).toBeTypeOf("function");
  });

  it.each(["a.json", "a.png", "README"])("reads %s, which has no format, as plain text", async (path) => {
    expect(await loadSearchReader(path)).toBe(readText);
  });
});

describe("readText", () => {
  it("gives the name, path, and content starting at the file's start", () => {
    expect(readText({ path: "a/b.txt", bytes: bytes("hello") })).toEqual({
      kind: "fields",
      isReadOnly: false,
      fields: [
        { name: "name", text: "b.txt", start: null, isReplaceable: false },
        { name: "path", text: "a/b.txt", start: null, isReplaceable: false },
        { name: "content", text: "hello", start: { kind: "text", line: 1, column: 1 }, isReplaceable: true },
      ],
    });
  });

  it("reads a file that isn't UTF-8 as it would open, read-only", () => {
    const reading = readText({ path: "a.txt", bytes: new Uint8Array([0x63, 0x61, 0x66, 0xe9]) });
    expect(reading).toMatchObject({ kind: "fields", isReadOnly: true });
    expect(reading.kind === "fields" && reading.fields[2]!.text).toBe("caf�");
  });

  it("calls a file with a NUL byte binary", () => {
    expect(readText({ path: "a.txt", bytes: new Uint8Array([0x61, 0x00]) })).toEqual({ kind: "binary" });
  });

  it("starts the content after a byte order mark", () => {
    const reading = readText({ path: "a.txt", bytes: new Uint8Array([0xef, 0xbb, 0xbf, 0x61]) });
    expect(reading.kind === "fields" && reading.fields[2]!.text).toBe("a");
  });
});
