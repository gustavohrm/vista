import { describe, expect, it } from "vitest";

import { contentField, fileFields } from "./fields";
import { type IndexedFile, MAX_INDEX_TEXT_BYTES, SearchIndex } from "./search-index";

function file(path: string, content = "text", folderId = "f1"): IndexedFile {
  return {
    folderId,
    path,
    size: content.length,
    modifiedAt: 1,
    createdAt: null,
    fields: [...fileFields(path), contentField(content)],
    isReadOnly: false,
  };
}

const paths = (index: SearchIndex) => [...index.files()].map((entry) => entry.path).toSorted();

describe("SearchIndex", () => {
  it("replaces a file indexed again, counting its text once", () => {
    const index = new SearchIndex();
    index.put(file("a.md", "one"));
    index.put(file("a.md", "two!"));
    expect(index.counts()).toMatchObject({ files: 1, textBytes: ("a.md".length * 2 + "two!".length) * 2 });
  });

  it("holds the same path in two folders apart", () => {
    const index = new SearchIndex();
    index.put(file("a.md", "x", "f1"));
    index.put(file("a.md", "x", "f2"));
    index.removeFolder("f1");
    expect([...index.files()].map((entry) => entry.folderId)).toEqual(["f2"]);
  });

  it("counts skipped files by reason, and indexing one again stops counting it", () => {
    const index = new SearchIndex();
    index.skip("f1", "big.md", "too-large");
    index.skip("f1", "image.txt", "binary");
    index.skip("f1", "data.json", "no-reader");
    index.put(file("big.md"));
    expect(index.counts().skipped).toEqual({
      "too-large": 0,
      binary: 1,
      "no-reader": 1,
      unreadable: 0,
      "over-memory": 0,
    });
  });

  it("leaves out a file past the memory limit and counts it", () => {
    const index = new SearchIndex();
    const half = "x".repeat(MAX_INDEX_TEXT_BYTES / 4);
    expect(index.put(file("a.txt", half))).toBe(true);
    expect(index.put(file("b.txt", half))).toBe(false);
    expect(paths(index)).toEqual(["a.txt"]);
    expect(index.counts().skipped["over-memory"]).toBe(1);
  });

  it("removes a directory and everything in it, but not a sibling sharing its prefix", () => {
    const index = new SearchIndex();
    for (const path of ["notes/a.md", "notes/sub/b.md", "notes-old/c.md"]) {
      index.put(file(path));
    }
    index.remove("f1", "notes");
    expect(paths(index)).toEqual(["notes-old/c.md"]);
  });

  it("moves a directory's files, updating their name and path fields but not what was read", () => {
    const index = new SearchIndex();
    index.put({
      ...file("notes/a.md"),
      fields: [
        ...file("notes/a.md").fields,
        { name: "path", text: "kept", start: { kind: "text", line: 2, column: 7 }, isReplaceable: true },
      ],
    });
    index.move("f1", "notes", "archive/notes");
    const moved = index.get("f1", "archive/notes/a.md");
    expect(moved?.fields.map((field) => field.text)).toEqual(["a.md", "archive/notes/a.md", "text", "kept"]);
    expect(index.get("f1", "notes/a.md")).toBeUndefined();
  });

  it("renames a file's name field", () => {
    const index = new SearchIndex();
    index.put(file("a.md"));
    index.move("f1", "a.md", "b.md");
    expect(index.get("f1", "b.md")?.fields[0]?.text).toBe("b.md");
  });

  it("keeps a skipped file's reason when it moves", () => {
    const index = new SearchIndex();
    index.skip("f1", "big.md", "too-large");
    index.move("f1", "big.md", "huge.md");
    index.keepOnly("f1", new Set(["huge.md"]));
    expect(index.counts().skipped["too-large"]).toBe(1);
  });

  it("drops the files a new listing doesn't have", () => {
    const index = new SearchIndex();
    index.put(file("a.md"));
    index.put(file("b.md"));
    index.skip("f1", "c.md", "binary");
    index.keepOnly("f1", new Set(["b.md"]));
    expect(paths(index)).toEqual(["b.md"]);
    expect(index.counts().skipped.binary).toBe(0);
  });
});
