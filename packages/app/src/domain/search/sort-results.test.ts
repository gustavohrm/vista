import { describe, expect, it } from "vitest";

import type { FileResult } from "./match";
import { sortResults } from "./sort-results";

const file = (path: string, values: Partial<FileResult> = {}): FileResult => ({
  folderId: "w",
  path,
  size: 0,
  modifiedAt: 0,
  createdAt: null,
  isReadOnly: false,
  matches: [],
  score: 0,
  ...values,
});

const paths = (files: FileResult[]) => files.map((result) => result.path);

describe("sortResults", () => {
  const files = [
    file("b/z.md", { size: 10, modifiedAt: 3, createdAt: 1 }),
    file("a.md", { size: 30, modifiedAt: 1, createdAt: null }),
    file("c/m.md", { size: 20, modifiedAt: 2, createdAt: 2 }),
  ];

  it("keeps the search's relevance order, or reverses it", () => {
    expect(paths(sortResults(files, { key: "relevance", isReversed: false }))).toEqual(["b/z.md", "a.md", "c/m.md"]);
    expect(paths(sortResults(files, { key: "relevance", isReversed: true }))).toEqual(["c/m.md", "a.md", "b/z.md"]);
  });

  it("orders names from A, and sizes and dates from the largest and newest", () => {
    expect(paths(sortResults(files, { key: "name", isReversed: false }))).toEqual(["a.md", "c/m.md", "b/z.md"]);
    expect(paths(sortResults(files, { key: "size", isReversed: false }))).toEqual(["a.md", "c/m.md", "b/z.md"]);
    expect(paths(sortResults(files, { key: "modified", isReversed: false }))).toEqual(["b/z.md", "c/m.md", "a.md"]);
  });

  it("puts a file whose creation time is unknown last", () => {
    expect(paths(sortResults(files, { key: "created", isReversed: false }))).toEqual(["c/m.md", "b/z.md", "a.md"]);
  });

  it("leaves the array it is given as it is", () => {
    sortResults(files, { key: "name", isReversed: true });
    expect(paths(files)).toEqual(["b/z.md", "a.md", "c/m.md"]);
  });
});
