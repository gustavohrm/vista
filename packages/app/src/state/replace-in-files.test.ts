import { describe, expect, it, vi } from "vitest";

import { searchFiles, type FileResult } from "../domain/search/match";
import { parseQuery } from "../domain/search/query";
import { readText } from "../domain/search/readers";
import { createReplacer } from "../domain/search/replace";
import { WorkspaceError, type WorkspaceFolder } from "../ports";
import { createMemoryWorkspace, type MemoryWorkspace } from "../test-support/memory-workspace";
import { replaceInFiles, type ReplaceInFilesOptions } from "./replace-in-files";

const folder: WorkspaceFolder = { id: "w", name: "Work", rootPath: "/work" };

/** Searches the workspace's files for `query`, as the index would, from what they hold now. */
async function searchOf(workspace: MemoryWorkspace, paths: string[], query: string): Promise<FileResult[]> {
  const indexed = await Promise.all(
    paths.map(async (path) => {
      const { bytes, stat } = await workspace.readFile(folder, path);
      const reading = readText({ path, bytes });
      if (reading.kind !== "fields") {
        throw new Error("Expected text.");
      }
      return { folderId: folder.id, path, size: stat.size, modifiedAt: stat.modifiedAt, createdAt: null, ...reading };
    }),
  );
  workspace.readFile.mockClear();
  const parsed = parseQuery(query, { isRegex: false, fieldNames: new Set(), now: new Date(0) });
  const outcome = searchFiles(indexed, parsed, { isMatchCase: false, isWholeWord: false, folders: [] });
  return outcome.kind === "results" ? outcome.files.toSorted((a, b) => a.path.localeCompare(b.path)) : [];
}

function run(workspace: MemoryWorkspace, files: FileResult[], options: Partial<ReplaceInFilesOptions> = {}) {
  const onWritten = vi.fn();
  const done = replaceInFiles({
    workspace,
    files,
    replace: createReplacer({ replacement: "dog", pattern: null, isMatchCase: false, isWholeWord: false }),
    folderOf: () => folder,
    hasUnsavedEdits: () => false,
    onWritten,
    ...options,
  });
  return { done, onWritten };
}

const outcomesOf = (results: Awaited<ReturnType<typeof replaceInFiles>>) =>
  results.map(({ file, outcome }) => [file.path, outcome]);

describe("replaceInFiles", () => {
  it("writes each file with its matches replaced, against the version the search read", async () => {
    const workspace = createMemoryWorkspace({ "a.txt": "cat\ncat", "b.txt": "a cat" });
    const files = await searchOf(workspace, ["a.txt", "b.txt"], "cat");
    const { done, onWritten } = run(workspace, files);

    expect(outcomesOf(await done)).toEqual([
      ["a.txt", { kind: "replaced", count: 2 }],
      ["b.txt", { kind: "replaced", count: 1 }],
    ]);
    expect(workspace.textOf("a.txt")).toBe("dog\ndog");
    expect(workspace.textOf("b.txt")).toBe("a dog");
    expect(workspace.writeFile.mock.calls[0]?.[3]).toEqual({ expected: { size: 7, modifiedAt: 2_000 } });
    expect(onWritten).toHaveBeenCalledWith(folder, "a.txt");
  });

  it("keeps a UTF-8 byte order mark", async () => {
    const workspace = createMemoryWorkspace({ "a.txt": "﻿cat" });
    const files = await searchOf(workspace, ["a.txt"], "cat");
    await run(workspace, files).done;
    const written = workspace.writeFile.mock.calls[0]?.[2];
    expect([...(written ?? [])]).toEqual([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("dog")]);
  });

  it("skips a file that changed since the search, rather than overwriting it", async () => {
    const workspace = createMemoryWorkspace({ "a.txt": "cat" });
    const files = await searchOf(workspace, ["a.txt"], "cat");
    workspace.changeExternally("a.txt", "cat and more");

    expect(outcomesOf(await run(workspace, files).done)).toEqual([["a.txt", { kind: "skipped", reason: "changed" }]]);
    expect(workspace.textOf("a.txt")).toBe("cat and more");
  });

  it("skips a file changed between its read and its write", async () => {
    const workspace = createMemoryWorkspace({ "a.txt": "cat" });
    const files = await searchOf(workspace, ["a.txt"], "cat");
    const read = workspace.readFile.getMockImplementation()!;
    workspace.readFile.mockImplementationOnce(async (...args) => {
      const contents = await read(...args);
      workspace.changeExternally("a.txt", "a cat");
      return contents;
    });

    expect(outcomesOf(await run(workspace, files).done)).toEqual([["a.txt", { kind: "skipped", reason: "changed" }]]);
    expect(workspace.textOf("a.txt")).toBe("a cat");
  });

  it("skips a file open with unsaved edits, and a read-only one, without reading them", async () => {
    const workspace = createMemoryWorkspace({ "a.txt": "cat", "b.txt": "cat" });
    const [a, b] = await searchOf(workspace, ["a.txt", "b.txt"], "cat");
    const { done } = run(workspace, [a!, { ...b!, isReadOnly: true }], {
      hasUnsavedEdits: (_folderId, path) => path === "a.txt",
    });

    expect(outcomesOf(await done)).toEqual([
      ["a.txt", { kind: "skipped", reason: "unsaved" }],
      ["b.txt", { kind: "skipped", reason: "read-only" }],
    ]);
    expect(workspace.readFile).not.toHaveBeenCalled();
  });

  it("leaves out a file whose matches are all in fields that can't be replaced", async () => {
    const workspace = createMemoryWorkspace({ "cat.txt": "nothing" });
    const files = await searchOf(workspace, ["cat.txt"], "cat");
    expect(files).toHaveLength(1);
    expect(await run(workspace, files).done).toEqual([]);
    expect(workspace.writeFile).not.toHaveBeenCalled();
  });

  it("goes on with the others when a write fails", async () => {
    const failure = new WorkspaceError("permission-denied", "No.");
    const workspace = createMemoryWorkspace({ "a.txt": "cat", "b.txt": "cat" });
    const files = await searchOf(workspace, ["a.txt", "b.txt"], "cat");
    const write = workspace.writeFile.getMockImplementation()!;
    workspace.writeFile.mockImplementationOnce(async () => Promise.reject(failure)).mockImplementation(write);

    expect(outcomesOf(await run(workspace, files).done)).toEqual([
      ["a.txt", { kind: "failed", error: failure }],
      ["b.txt", { kind: "replaced", count: 1 }],
    ]);
  });
});
