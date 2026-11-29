import { describe, expect, it } from "vitest";

import { handleIndexRequest } from "./index-requests";
import { MAX_RESULT_MATCHES } from "./match";
import { SearchIndex } from "./search-index";
import { runRegexJob, startSearch, type RegexPart, type SearchRequest } from "./search-requests";

async function indexOf(files: Record<string, string>): Promise<SearchIndex> {
  const index = new SearchIndex();
  for (const [path, text] of Object.entries(files)) {
    const bytes = new TextEncoder().encode(text);
    // oxlint-disable-next-line eslint/no-await-in-loop -- the files are indexed one after another, as the worker does
    await handleIndexRequest(index, {
      type: "index",
      folderId: "w",
      path,
      bytes,
      size: bytes.length,
      modifiedAt: 0,
      createdAt: null,
    });
  }
  return index;
}

const request = (text: string, isRegex = false): SearchRequest => ({
  text,
  isRegex,
  isMatchCase: false,
  isWholeWord: false,
  folders: [{ id: "w", name: "Work" }],
  now: 0,
});

describe("startSearch", () => {
  it("searches words in place, with the fields the files have as filter keys", async () => {
    const index = await indexOf({ "a.md": "---\nstatus: done\n---\nplan", "b.md": "plan" });
    const started = startSearch(index, request("plan status:done"));
    expect(started).toMatchObject({ problems: [], outcome: { kind: "results", files: [{ path: "a.md" }] } });
  });

  it("hands a regular expression over as a job, with the files the other filters leave", async () => {
    const index = await indexOf({ "a.md": "x1", "a.txt": "x2" });
    const started = startSearch(index, request("x\\d type:md name:a", true));
    expect("job" in started && started.job.files.map((file) => file.path)).toEqual(["a.md"]);
    expect("job" in started && started.job.query.filters.map((filter) => filter.key)).toEqual(["name"]);
  });

  it("says an invalid regular expression at once", async () => {
    const index = await indexOf({ "a.md": "x" });
    expect(startSearch(index, request("(", true))).toMatchObject({ outcome: { kind: "invalid-regex" } });
  });
});

describe("runRegexJob", () => {
  it("reports what it finds in parts, the last one done", async () => {
    const files = Object.fromEntries(Array.from({ length: 60 }, (_, number) => [`n${number}.txt`, "hit"]));
    const started = startSearch(await indexOf(files), request("h.t", true));
    const parts: RegexPart[] = [];
    runRegexJob("job" in started ? started.job : (undefined as never), (part) => parts.push(part));
    expect(parts.map((part) => [part.files.length, part.isDone])).toEqual([
      [25, false],
      [25, false],
      [10, true],
    ]);
  });

  it(`stops at ${MAX_RESULT_MATCHES.toLocaleString("en")} matches across parts`, async () => {
    const files = Object.fromEntries(Array.from({ length: 30 }, (_, number) => [`n${number}.txt`, "a\n".repeat(400)]));
    const started = startSearch(await indexOf(files), request("a", true));
    const parts: RegexPart[] = [];
    runRegexJob("job" in started ? started.job : (undefined as never), (part) => parts.push(part));
    expect(parts.reduce((total, part) => total + part.matchCount, 0)).toBe(MAX_RESULT_MATCHES);
    expect(parts.at(-1)).toMatchObject({ isTruncated: true, isDone: true });
  });

  it("reports one empty part, done, when no file is left", () => {
    const parts: RegexPart[] = [];
    runRegexJob(
      {
        files: [],
        query: { terms: [], pattern: "a", filters: [], problems: [] },
        options: { isMatchCase: false, isWholeWord: false },
      },
      (part) => parts.push(part),
    );
    expect(parts).toEqual([{ files: [], matchCount: 0, isTruncated: false, isDone: true }]);
  });
});
