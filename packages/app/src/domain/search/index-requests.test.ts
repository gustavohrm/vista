import { describe, expect, it } from "vitest";

import { handleIndexRequest } from "./index-requests";
import { SearchIndex } from "./search-index";

const indexRequest = (path: string, bytes: Uint8Array) =>
  ({ type: "index", folderId: "f1", path, bytes, size: bytes.length, modifiedAt: 5, createdAt: null }) as const;

describe("handleIndexRequest", () => {
  it("reads a file with its format's reader and holds its fields, size, and dates", async () => {
    const index = new SearchIndex();
    await handleIndexRequest(index, indexRequest("a.md", new TextEncoder().encode("# Plan\n")));
    const held = index.get("f1", "a.md");
    expect(held).toMatchObject({ size: 7, modifiedAt: 5, createdAt: null, isReadOnly: false });
    expect(held?.fields.find((field) => field.name === "title")?.text).toBe("Plan");
  });

  it("marks a file that isn't UTF-8 read-only", async () => {
    const index = new SearchIndex();
    await handleIndexRequest(index, indexRequest("a.txt", new Uint8Array([0xe9])));
    expect(index.get("f1", "a.txt")?.isReadOnly).toBe(true);
  });

  it("skips a binary file and a format with no reader, and answers with the counts", async () => {
    const index = new SearchIndex();
    await handleIndexRequest(index, indexRequest("a.txt", new Uint8Array([0])));
    const counts = await handleIndexRequest(index, indexRequest("a.json", new TextEncoder().encode("{}")));
    expect(counts).toMatchObject({ files: 0, skipped: { binary: 1, "no-reader": 1 } });
  });
});
