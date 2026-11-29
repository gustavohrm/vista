import { describe, expect, it, vi } from "vitest";

import { handleIndexRequest } from "../domain/search/index-requests";
import { SearchIndex } from "../domain/search/search-index";
import { WorkspaceError, type WorkspaceFolder } from "../ports";
import { createMemoryWorkspace } from "../test-support/memory-workspace";
import { createSearchIndexer, MAX_CONCURRENT_READS } from "./search-indexer";

const folder: WorkspaceFolder = { id: "workspace-1", name: "My Notes", rootPath: "/notes" };

function setUp(files: Record<string, string | Uint8Array>, maxBytes: number | (() => number) = 1_000) {
  const workspace = createMemoryWorkspace(files);
  const index = new SearchIndex();
  const indexer = createSearchIndexer({
    workspace,
    index: { send: (request) => handleIndexRequest(index, request) },
    maxBytes: typeof maxBytes === "number" ? () => maxBytes : maxBytes,
  });
  const contentOf = (path: string) =>
    index.get(folder.id, path)?.fields.find((field) => field.name === "content")?.text;
  const paths = () => [...index.files()].map((file) => file.path).toSorted();
  return { workspace, index, indexer, contentOf, paths };
}

describe("createSearchIndexer sync", () => {
  it("indexes every file and reports its progress", async () => {
    const { indexer, paths } = setUp({ "a.md": "# A", "b.txt": "b", "c.csv": "x,y" });
    const progress = vi.fn();
    await indexer.sync([folder], progress);
    expect(paths()).toEqual(["a.md", "b.txt", "c.csv"]);
    expect(progress).toHaveBeenNthCalledWith(1, { done: 0, total: 3 });
    expect(progress).toHaveBeenLastCalledWith({ done: 3, total: 3 });
  });

  it("skips a file over the size limit without reading it", async () => {
    const { indexer, workspace, index } = setUp({ "big.md": "x".repeat(20) }, 10);
    const { counts } = await indexer.sync([folder]);
    expect(workspace.readFile).not.toHaveBeenCalled();
    expect(counts?.skipped["too-large"]).toBe(1);
    expect(index.counts().files).toBe(0);
  });

  it("reads again only the files whose size or modification time changed", async () => {
    const { indexer, workspace, contentOf } = setUp({ "a.md": "old", "b.md": "same" });
    await indexer.sync([folder]);
    workspace.changeExternally("a.md", "new");
    workspace.readFile.mockClear();
    await indexer.sync([folder]);
    expect(workspace.readFile.mock.calls.map(([, path]) => path)).toEqual(["a.md"]);
    expect(contentOf("a.md")).toBe("new");
  });

  it("drops the files deleted since the last sync", async () => {
    const { indexer, workspace, paths } = setUp({ "a.md": "a", "b.md": "b" });
    await indexer.sync([folder]);
    workspace.deleteExternally("a.md");
    await indexer.sync([folder]);
    expect(paths()).toEqual(["b.md"]);
  });

  it("counts a folder it can't list, and keeps what it had indexed there", async () => {
    const { indexer, workspace, paths } = setUp({ "a.md": "a" });
    await indexer.sync([folder]);
    workspace.readTree.mockRejectedValueOnce(new WorkspaceError("permission-denied", "needs access again"));
    const result = await indexer.sync([folder]);
    expect(result.unreachableFolders).toBe(1);
    expect(paths()).toEqual(["a.md"]);
  });

  it("reads a skipped file once the size limit grows past it, and skips an indexed one once it shrinks", async () => {
    let limit = 10;
    const { indexer, paths } = setUp({ "big.md": "x".repeat(20), "small.md": "x".repeat(5) }, () => limit);
    await indexer.sync([folder]);
    expect(paths()).toEqual(["small.md"]);
    limit = 30;
    await indexer.sync([folder]);
    expect(paths()).toEqual(["big.md", "small.md"]);
    limit = 3;
    const { counts } = await indexer.sync([folder]);
    expect(paths()).toEqual([]);
    expect(counts?.skipped["too-large"]).toBe(2);
  });

  it("counts a directory it can't list, and keeps what it had indexed there", async () => {
    const { indexer, workspace, paths } = setUp({ "private/a.md": "a", "b.md": "b" });
    await indexer.sync([folder]);
    workspace.readTree.mockResolvedValueOnce([
      { id: "b.md", name: "b.md", path: "b.md", kind: "file", extension: "md" },
      { id: "private", name: "private", path: "private", kind: "directory", isUnreadable: true },
    ]);
    const result = await indexer.sync([folder]);
    expect(result.unreachableFolders).toBe(1);
    expect(paths()).toEqual(["b.md", "private/a.md"]);
  });

  it("keeps a file Vista wrote while the sync was reading", async () => {
    const { indexer, workspace, paths } = setUp({ "a.md": "a" });
    let release = () => {};
    const read = workspace.readFile.getMockImplementation()!;
    workspace.readFile.mockImplementationOnce(async (...args) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return read(...args);
    });
    const syncing = indexer.sync([folder]);
    await vi.waitFor(() => expect(workspace.readFile).toHaveBeenCalled());
    await workspace.writeFile(folder, "b.md", new TextEncoder().encode("b"));
    await indexer.refreshFile(folder, "b.md");
    release();
    await syncing;
    expect(paths()).toEqual(["a.md", "b.md"]);
  });

  it("treats a file deleted between listing and reading as gone", async () => {
    const { indexer, workspace, paths } = setUp({ "a.md": "a" });
    workspace.readFile.mockRejectedValueOnce(new WorkspaceError("not-found", "gone"));
    await indexer.sync([folder]);
    expect(paths()).toEqual([]);
  });

  it("keeps the creation time a host reports, and null where it can't tell", async () => {
    const { indexer, workspace, index } = setUp({ "a.md": "a", "b.md": "b" });
    const read = workspace.readFile.getMockImplementation()!;
    workspace.readFile.mockImplementation(async (target, path) => {
      const contents = await read(target, path);
      return path === "a.md" ? { ...contents, stat: { ...contents.stat, createdAt: 42 } } : contents;
    });
    await indexer.sync([folder]);
    expect(index.get(folder.id, "a.md")?.createdAt).toBe(42);
    expect(index.get(folder.id, "b.md")?.createdAt).toBeNull();
  });

  it(`reads at most ${MAX_CONCURRENT_READS} files at once`, async () => {
    const files = Object.fromEntries(Array.from({ length: 40 }, (_, number) => [`n${number}.md`, "x"]));
    const { indexer, workspace } = setUp(files);
    let reading = 0;
    let most = 0;
    const read = workspace.readFile.getMockImplementation()!;
    workspace.readFile.mockImplementation(async (...args) => {
      reading += 1;
      most = Math.max(most, reading);
      await new Promise((resolve) => setTimeout(resolve, 1));
      reading -= 1;
      return read(...args);
    });
    await indexer.sync([folder]);
    expect(most).toBe(MAX_CONCURRENT_READS);
  });
});

describe("createSearchIndexer after Vista's own changes", () => {
  it("indexes unsaved edits in place of the file, and a sync leaves them", async () => {
    const { indexer, workspace, contentOf } = setUp({ "a.md": "on disk" });
    await indexer.sync([folder]);
    await indexer.setBuffer(folder, "a.md", "typed");
    workspace.changeExternally("a.md", "changed on disk");
    await indexer.sync([folder]);
    expect(contentOf("a.md")).toBe("typed");
  });

  it("keeps unsaved edits that came in while the file was being read", async () => {
    const { indexer, workspace, contentOf } = setUp({ "a.md": "on disk" });
    let release = () => {};
    const read = workspace.readFile.getMockImplementation()!;
    workspace.readFile.mockImplementationOnce(async (...args) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return read(...args);
    });
    const syncing = indexer.sync([folder]);
    await vi.waitFor(() => expect(workspace.readFile).toHaveBeenCalled());
    await indexer.setBuffer(folder, "a.md", "typed");
    release();
    await syncing;
    expect(contentOf("a.md")).toBe("typed");
  });

  it("keeps unsaved edits to a file deleted on disk", async () => {
    const { indexer, workspace, contentOf } = setUp({ "a.md": "on disk" });
    await indexer.sync([folder]);
    await indexer.setBuffer(folder, "a.md", "typed");
    workspace.deleteExternally("a.md");
    await indexer.sync([folder]);
    expect(contentOf("a.md")).toBe("typed");
  });

  it("reads the file from disk again once its edits are saved or dropped", async () => {
    const { indexer, contentOf } = setUp({ "a.md": "on disk" });
    await indexer.sync([folder]);
    await indexer.setBuffer(folder, "a.md", "typed");
    await indexer.refreshFile(folder, "a.md");
    expect(contentOf("a.md")).toBe("on disk");
  });

  it("follows a move without reading the file again", async () => {
    const { indexer, workspace, paths } = setUp({ "notes/a.md": "a" });
    await indexer.sync([folder]);
    workspace.readFile.mockClear();
    await indexer.moved(folder, "notes", "archive");
    expect(paths()).toEqual(["archive/a.md"]);
    expect(workspace.readFile).not.toHaveBeenCalled();
  });

  it("reads a file renamed to another format with that format's reader", async () => {
    const { indexer, workspace, index } = setUp({ "a.txt": "# Plan" });
    await indexer.sync([folder]);
    await workspace.move(folder, "a.txt", "a.md");
    await indexer.moved(folder, "a.txt", "a.md");
    expect(index.get(folder.id, "a.md")?.fields.find((field) => field.name === "title")?.text).toBe("Plan");
    expect(index.get(folder.id, "a.txt")).toBeUndefined();
  });

  it("does not read a moved file again at the next sync", async () => {
    const { indexer, workspace } = setUp({ "a.md": "a" });
    await indexer.sync([folder]);
    await workspace.move(folder, "a.md", "b.md");
    await indexer.moved(folder, "a.md", "b.md");
    workspace.readFile.mockClear();
    await indexer.sync([folder]);
    expect(workspace.readFile).not.toHaveBeenCalled();
  });

  it("drops a deleted directory's files", async () => {
    const { indexer, paths } = setUp({ "notes/a.md": "a", "b.md": "b" });
    await indexer.sync([folder]);
    await indexer.removed(folder, "notes");
    expect(paths()).toEqual(["b.md"]);
  });

  it("drops the unsaved edits of a file Vista deleted before it was ever read", async () => {
    const { indexer, workspace, contentOf } = setUp({});
    await indexer.setBuffer(folder, "new.md", "typed");
    await indexer.removed(folder, "new.md");
    workspace.changeExternally("new.md", "on disk");
    await indexer.sync([folder]);
    expect(contentOf("new.md")).toBe("on disk");
  });

  it("drops a folder that left the workspace", async () => {
    const { indexer, paths } = setUp({ "a.md": "a" });
    await indexer.sync([folder]);
    await indexer.removeFolder(folder);
    expect(paths()).toEqual([]);
  });
});

describe("createSearchIndexer with Vista's changes during a sync", () => {
  /** Holds the sync's first read until `release` is called. */
  function holdFirstRead(workspace: ReturnType<typeof setUp>["workspace"]) {
    const held = { release: () => {} };
    const read = workspace.readFile.getMockImplementation()!;
    workspace.readFile.mockImplementationOnce(async (...args) => {
      const contents = await read(...args);
      await new Promise<void>((resolve) => {
        held.release = resolve;
      });
      return contents;
    });
    return held;
  }

  it("drops a read that a save of the same file overtook", async () => {
    const { indexer, workspace, contentOf } = setUp({ "a.md": "old" });
    const held = holdFirstRead(workspace);
    const syncing = indexer.sync([folder]);
    await vi.waitFor(() => expect(workspace.readFile).toHaveBeenCalled());
    await workspace.writeFile(folder, "a.md", new TextEncoder().encode("saved"));
    await indexer.refreshFile(folder, "a.md");
    held.release();
    await syncing;
    expect(contentOf("a.md")).toBe("saved");
  });

  it("drops a read of a file Vista deleted meanwhile", async () => {
    const { indexer, workspace, paths } = setUp({ "a.md": "a" });
    const held = holdFirstRead(workspace);
    const syncing = indexer.sync([folder]);
    await vi.waitFor(() => expect(workspace.readFile).toHaveBeenCalled());
    await workspace.remove(folder, "a.md");
    await indexer.removed(folder, "a.md");
    held.release();
    await syncing;
    expect(paths()).toEqual([]);
  });

  it("indexes a file Vista renamed before the sync had read it", async () => {
    const { indexer, workspace, paths } = setUp({ "a.md": "a", "b.md": "b" });
    // The sync has listed a.md but not yet looked at it.
    let release = () => {};
    const stat = workspace.stat.getMockImplementation()!;
    workspace.stat.mockImplementation(async (...args) => {
      if (args[1] === "a.md") {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return stat(...args);
    });
    const syncing = indexer.sync([folder]);
    await vi.waitFor(() => expect(workspace.stat).toHaveBeenCalledWith(folder, "a.md"));
    await workspace.move(folder, "a.md", "renamed.md");
    await indexer.moved(folder, "a.md", "renamed.md");
    release();
    await syncing;
    expect(paths()).toEqual(["b.md", "renamed.md"]);
  });

  it("keeps nothing of a folder that left while it was being read", async () => {
    const { indexer, workspace, paths } = setUp({ "a.md": "a" });
    const held = holdFirstRead(workspace);
    const syncing = indexer.sync([folder]);
    await vi.waitFor(() => expect(workspace.readFile).toHaveBeenCalled());
    await indexer.removeFolder(folder);
    held.release();
    await syncing;
    expect(paths()).toEqual([]);
  });

  it("skips a file that can't be read, so the footer counts it", async () => {
    const { indexer, workspace, paths } = setUp({ "a.md": "a" });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    workspace.readFile.mockRejectedValueOnce(new WorkspaceError("permission-denied", "denied"));
    const { counts } = await indexer.sync([folder]);
    expect(paths()).toEqual([]);
    expect(counts?.skipped.unreadable).toBe(1);
  });
});
