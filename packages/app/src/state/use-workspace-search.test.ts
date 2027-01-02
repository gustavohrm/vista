import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceFolder } from "../ports";
import { createMemoryWorkspace } from "../test-support/memory-workspace";
import { createInThreadIndexPort, type IndexWorkerPort } from "./index-worker-port";
import {
  AWAY_BEFORE_SYNC_MS,
  useWorkspaceSearch,
  type SearchableBuffer,
  type SearchableFolder,
} from "./use-workspace-search";

const folder: WorkspaceFolder = { id: "workspace-1", name: "Notes", rootPath: "/notes" };
const FOLDERS: SearchableFolder[] = [{ folder, name: "Notes" }];
const WORDS = { isRegex: false, isMatchCase: false, isWholeWord: false };

function setUp(files: Record<string, string>, createPort: () => IndexWorkerPort = createInThreadIndexPort) {
  const workspace = createMemoryWorkspace(files);
  const rendered = renderHook(
    ({ buffers }: { buffers: SearchableBuffer[] }) =>
      useWorkspaceSearch({ workspace, folders: FOLDERS, buffers, maxBytes: 1_000_000, createPort }),
    { initialProps: { buffers: [] as SearchableBuffer[] } },
  );
  const paths = async (text: string) => {
    const answer = await rendered.result.current.search({ ...WORDS, text });
    return answer?.outcome.kind === "results" ? answer.outcome.files.map((file) => file.path) : null;
  };
  return { workspace, ...rendered, paths };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("useWorkspaceSearch", () => {
  it("builds the index when the workspace opens", async () => {
    const { result, paths } = setUp({ "a.md": "plan", "b.md": "other" });
    // Each file read counts at once; the progress ends after the last one.
    await waitFor(() => expect(result.current).toMatchObject({ counts: { files: 2 }, progress: null }));
    await expect(paths("plan")).resolves.toEqual(["a.md"]);
  });

  it("searches unsaved edits, then the disk once they're saved or dropped", async () => {
    const { result, rerender, paths } = setUp({ "a.md": "on disk" });
    await waitFor(() => expect(result.current.counts?.files).toBe(1));
    const buffer = { key: "k", folderId: folder.id, path: "a.md", content: "typed", isDirty: true };
    rerender({ buffers: [buffer] });
    await waitFor(() => expect(paths("typed")).resolves.toEqual(["a.md"]));
    rerender({ buffers: [{ ...buffer, content: "on disk", isDirty: false }] });
    await waitFor(() => expect(paths("typed")).resolves.toEqual([]));
  });

  it("reads a file Vista wrote, and follows a move and a delete", async () => {
    const { result, workspace, paths } = setUp({ "a.md": "old" });
    await waitFor(() => expect(result.current.counts?.files).toBe(1));
    await workspace.writeFile(folder, "a.md", new TextEncoder().encode("new"));
    act(() => result.current.fileChanged(folder, "a.md"));
    await waitFor(() => expect(paths("new")).resolves.toEqual(["a.md"]));
    await workspace.move(folder, "a.md", "b.md");
    act(() => result.current.moved(folder, "a.md", "b.md"));
    await waitFor(() => expect(paths("new")).resolves.toEqual(["b.md"]));
    act(() => result.current.removed(folder, "b.md"));
    await waitFor(() => expect(paths("new")).resolves.toEqual([]));
  });

  it("syncs with the disk when the window comes back after 30 seconds away, not sooner", async () => {
    const { result, workspace, paths } = setUp({ "a.md": "old" });
    await waitFor(() => expect(result.current.counts?.files).toBe(1));
    workspace.changeExternally("a.md", "changed");
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(0);
    act(() => void window.dispatchEvent(new Event("blur")));
    now.mockReturnValue(AWAY_BEFORE_SYNC_MS - 1);
    act(() => void window.dispatchEvent(new Event("focus")));
    await expect(paths("changed")).resolves.toEqual([]);
    act(() => void window.dispatchEvent(new Event("blur")));
    now.mockReturnValue(2 * AWAY_BEFORE_SYNC_MS);
    act(() => void window.dispatchEvent(new Event("focus")));
    now.mockRestore();
    await waitFor(() => expect(paths("changed")).resolves.toEqual(["a.md"]));
  });

  it("syncs on Refresh", async () => {
    const { result, workspace, paths } = setUp({ "a.md": "old" });
    await waitFor(() => expect(result.current.counts?.files).toBe(1));
    workspace.changeExternally("a.md", "changed");
    act(() => result.current.refresh());
    await waitFor(() => expect(paths("changed")).resolves.toEqual(["a.md"]));
  });

  it("gives a restarted index the unsaved edits, and ends the restarted worker when the workspace closes", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const ports: IndexWorkerPort[] = [];
    let isStopped = false;
    const createPort = () => {
      const port = createInThreadIndexPort();
      const isFirst = ports.length === 0;
      const wrapped: IndexWorkerPort = {
        ...port,
        send: (request) => (isFirst && isStopped ? Promise.reject(new Error("stopped")) : port.send(request)),
        terminate: vi.fn(port.terminate),
      };
      ports.push(wrapped);
      return wrapped;
    };
    const workspace = createMemoryWorkspace({ "a.md": "on disk", "b.md": "other" });
    const rendered = renderHook(
      ({ folders, buffers }: { folders: SearchableFolder[]; buffers: SearchableBuffer[] }) =>
        useWorkspaceSearch({ workspace, folders, buffers, maxBytes: 1_000_000, createPort }),
      { initialProps: { folders: FOLDERS, buffers: [] as SearchableBuffer[] } },
    );
    const paths = async (text: string) => {
      const answer = await rendered.result.current.search({ ...WORDS, text });
      return answer?.outcome.kind === "results" ? answer.outcome.files.map((file) => file.path) : null;
    };
    await waitFor(() => expect(rendered.result.current.counts?.files).toBe(2));
    const buffers = [{ key: "k", folderId: folder.id, path: "a.md", content: "typed", isDirty: true }];
    rendered.rerender({ folders: FOLDERS, buffers });
    await waitFor(() => expect(paths("typed")).resolves.toEqual(["a.md"]));

    isStopped = true;
    act(() => rendered.result.current.fileChanged(folder, "b.md"));
    await waitFor(() => expect(ports).toHaveLength(2));
    await waitFor(() => expect(rendered.result.current.counts?.files).toBe(2));
    await expect(paths("typed")).resolves.toEqual(["a.md"]);

    rendered.rerender({ folders: [], buffers });
    expect(ports[1]!.terminate).toHaveBeenCalled();
    error.mockRestore();
  });

  it("doesn't start a sync on Refresh while a restarted index gets the unsaved edits", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let ports = 0;
    let isStopped = false;
    let release = () => {};
    const createPort = () => {
      const port = createInThreadIndexPort();
      ports += 1;
      const isFirst = ports === 1;
      return {
        ...port,
        send: async (request: Parameters<typeof port.send>[0]) => {
          if (isFirst && isStopped) {
            throw new Error("stopped");
          }
          if (!isFirst && request.type === "index" && request.modifiedAt === 0) {
            // The unsaved edits going into the restarted index wait until released.
            await new Promise<void>((resolve) => {
              release = resolve;
            });
          }
          return port.send(request);
        },
      };
    };
    const workspace = createMemoryWorkspace({ "a.md": "on disk" });
    const buffer = { key: "k", folderId: folder.id, path: "a.md", content: "typed", isDirty: true };
    const { result, rerender } = renderHook(
      ({ buffers }: { buffers: SearchableBuffer[] }) =>
        useWorkspaceSearch({ workspace, folders: FOLDERS, buffers, maxBytes: 1_000_000, createPort }),
      { initialProps: { buffers: [] as SearchableBuffer[] } },
    );
    await waitFor(() => expect(result.current.counts?.files).toBe(1));
    rerender({ buffers: [buffer] });
    await waitFor(() => expect(result.current.version).toBeGreaterThan(2));

    isStopped = true;
    act(() => result.current.fileChanged(folder, "a.md"));
    await waitFor(() => expect(ports).toBe(2));
    const listed = workspace.readTree.mock.calls.length;
    act(() => result.current.refresh());
    await Promise.resolve();
    expect(workspace.readTree.mock.calls.length).toBe(listed);
    release();
    await waitFor(() => expect(result.current.isRestarting).toBe(false));
    error.mockRestore();
  });

  it("starts a stopped index again and builds it from the disk", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let isFirst = true;
    const createPort = () => {
      const port = createInThreadIndexPort();
      if (isFirst) {
        isFirst = false;
        let sent = 0;
        // The first port stops after the first file, as a worker that runs out of memory would.
        return {
          ...port,
          send: (request: Parameters<typeof port.send>[0]) =>
            sent++ === 0 ? port.send(request) : Promise.reject(new Error("stopped")),
        };
      }
      return port;
    };
    const { result, paths } = setUp({ "a.md": "plan", "b.md": "plan" }, createPort);
    await waitFor(() => expect(result.current.counts?.files).toBe(2));
    expect(result.current.isRestarting).toBe(false);
    await expect(paths("plan")).resolves.toHaveLength(2);
    expect(error).toHaveBeenCalledWith("The search index stopped:", expect.any(Error));
    error.mockRestore();
  });
});
