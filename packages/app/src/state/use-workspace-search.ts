import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { SearchFolder } from "../domain/search/match";
import type { IndexCounts } from "../domain/search/search-index";
import type { SearchRequest } from "../domain/search/search-requests";
import type { WorkspaceCapability, WorkspaceFolder } from "../ports";
import { createSearchPort, type IndexWorkerPort, type SearchAnswer } from "./index-worker-port";
import { createSearchIndexer, type IndexProgress, type SearchIndexer } from "./search-indexer";

/** How long the window must have been away before coming back syncs the index with the disk. */
export const AWAY_BEFORE_SYNC_MS = 30_000;
/** How often the index's state reaches the view while files are indexed, so it doesn't render per file. */
const STATE_INTERVAL_MS = 250;
/** How long typing pauses before unsaved edits are indexed. */
const BUFFER_DELAY_MS = 300;

/** A workspace folder that is open, with the name `in:` matches. */
export interface SearchableFolder {
  folder: WorkspaceFolder;
  name: string;
}

/** An open tab's buffer, which is searched in place of the file on disk while it has unsaved edits. */
export interface SearchableBuffer {
  key: string;
  folderId: string;
  path: string;
  content: string;
  isDirty: boolean;
}

export interface WorkspaceSearchState {
  /** How far the index has come while it is built or synced; null when it is up to date. */
  progress: IndexProgress | null;
  counts: IndexCounts | null;
  /** Folders that couldn't be listed at the last sync, such as one that needs access again. */
  unreachableFolders: number;
  /** Whether a worker stopped and the index is being built again. */
  isRestarting: boolean;
  /** Changes each time the index changes, so results on screen can be searched again in place. */
  version: number;
}

export interface WorkspaceSearch extends WorkspaceSearchState {
  /** Runs a search, stopping the one in progress, whose promise resolves with null. */
  search(request: Omit<SearchRequest, "folders" | "now">): Promise<SearchAnswer | null>;
  stopSearch(): void;
  /** Lists the folders again and reads the files that changed, as **Refresh** does. */
  refresh(): void;
  /** Reads a file Vista created or wrote again. */
  fileChanged(folder: WorkspaceFolder, path: string): void;
  /** Follows a file or directory Vista moved or renamed. */
  moved(folder: WorkspaceFolder, from: string, to: string): void;
  /** Drops a file or directory Vista deleted. */
  removed(folder: WorkspaceFolder, path: string): void;
}

interface UseWorkspaceSearchOptions {
  workspace: WorkspaceCapability;
  /** The open workspace's reachable folders; empty while no workspace is open. */
  folders: readonly SearchableFolder[];
  buffers: readonly SearchableBuffer[];
  /** The **Largest file to open (MB)** setting, in bytes. */
  maxBytes: number;
  /** Starts the index's port; a test passes its own. */
  createPort?: () => IndexWorkerPort;
}

const IDLE: WorkspaceSearchState = {
  progress: null,
  counts: null,
  unreachableFolders: 0,
  isRestarting: false,
  version: 0,
};

/**
 * Keeps the workspace's search index, as `docs/specs/search.md`, "The index", describes: built when
 * the workspace opens, updated at once after Vista's own changes, synced with the disk when the
 * window comes back after 30 seconds away and on **Refresh**, and built again when a worker stops.
 */
export function useWorkspaceSearch({
  workspace,
  folders,
  buffers,
  maxBytes,
  createPort = createSearchPort,
}: UseWorkspaceSearchOptions): WorkspaceSearch {
  const [state, setState] = useState<WorkspaceSearchState>(IDLE);
  const maxBytesRef = useRef(maxBytes);
  maxBytesRef.current = maxBytes;
  const foldersRef = useRef(folders);
  foldersRef.current = folders;

  /** What is shown next, gathered between renders while files are indexed. */
  const nextRef = useRef<WorkspaceSearchState>(IDLE);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const publish = useCallback((change: Partial<WorkspaceSearchState>, isUrgent = false) => {
    nextRef.current = { ...nextRef.current, ...change };
    if (isUrgent) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = undefined;
      setState(nextRef.current);
    } else {
      flushTimerRef.current ??= setTimeout(() => {
        flushTimerRef.current = undefined;
        setState(nextRef.current);
      }, STATE_INTERVAL_MS);
    }
  }, []);

  const engineRef = useRef<{ port: IndexWorkerPort; indexer: SearchIndexer } | null>(null);
  /** The sync that runs now, if any; only it clears this, so a sync a stopped worker left can't. */
  const isSyncingRef = useRef<object | null>(null);
  const isSyncAgainRef = useRef(false);

  const startEngine = useCallback(() => {
    const port = createPort();
    const indexer = createSearchIndexer({
      workspace,
      index: {
        send: async (request) => {
          const counts = await port.send(request);
          publish({ counts, version: nextRef.current.version + 1 });
          return counts;
        },
      },
      maxBytes: () => maxBytesRef.current,
    });
    engineRef.current = { port, indexer };
    return engineRef.current;
  }, [createPort, publish, workspace]);

  /** The unsaved edits the index holds, by buffer key. */
  const bufferedRef = useRef(new Map<string, SearchableBuffer>());
  const syncRef = useRef<() => Promise<void>>(async () => {});
  /** Runs an index task; a worker that stopped is started again and the index built again. */
  const runRef = useRef<(task: (indexer: SearchIndexer) => Promise<unknown>) => Promise<void>>(async () => {});
  runRef.current = async (task) => {
    const engine = engineRef.current;
    if (!engine) {
      return;
    }
    try {
      await task(engine.indexer);
    } catch (error) {
      if (engineRef.current !== engine) {
        return;
      }
      console.error("The search index stopped:", error);
      engine.port.terminate();
      const replacement = startEngine();
      publish({ isRestarting: true, counts: null }, true);
      // Holds the sync guard while the edits go in, so a Refresh meanwhile waits for the sync below.
      const recovery = {};
      isSyncingRef.current = recovery;
      // The new index gets the unsaved edits before the disk, which a sync then leaves them in place of.
      const byId = new Map(foldersRef.current.map(({ folder }) => [folder.id, folder]));
      await Promise.all(
        [...bufferedRef.current.values()].map(async (buffer) => {
          const folder = byId.get(buffer.folderId);
          if (folder) {
            // A failure here stops the new worker, which the sync below notices.
            await replacement.indexer.setBuffer(folder, buffer.path, buffer.content).catch(() => {});
          }
        }),
      );
      if (isSyncingRef.current === recovery) {
        isSyncingRef.current = null;
      }
      await syncRef.current();
    }
  };
  syncRef.current = async () => {
    if (isSyncingRef.current) {
      isSyncAgainRef.current = true;
      return;
    }
    const run = {};
    isSyncingRef.current = run;
    try {
      do {
        isSyncAgainRef.current = false;
        const targets = foldersRef.current.map(({ folder }) => folder);
        // oxlint-disable-next-line eslint/no-await-in-loop -- a sync asked for during one runs after it
        await runRef.current(async (indexer) => {
          const result = await indexer.sync(targets, (progress) =>
            publish({ progress }, progress.done === 0 || progress.done === progress.total),
          );
          publish(
            {
              progress: null,
              isRestarting: false,
              unreachableFolders: result.unreachableFolders,
              counts: result.counts ?? nextRef.current.counts,
            },
            true,
          );
        });
      } while (isSyncAgainRef.current && isSyncingRef.current === run);
    } finally {
      if (isSyncingRef.current === run) {
        isSyncingRef.current = null;
      }
    }
  };

  // The index lives while a workspace is open.
  const isOpen = folders.length > 0;
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    startEngine();
    return () => {
      // The engine now, which is a replacement if a worker stopped.
      engineRef.current?.port.terminate();
      engineRef.current = null;
      nextRef.current = IDLE;
      setState(IDLE);
    };
  }, [isOpen, startEngine]);

  // Builds the index when the workspace opens and syncs it when its folders change; drops the
  // folders that left.
  const folderIds = folders.map(({ folder }) => folder.id).join("\u0000");
  const indexedFoldersRef = useRef(new Map<string, WorkspaceFolder>());
  useEffect(() => {
    if (folderIds === "") {
      indexedFoldersRef.current.clear();
      return;
    }
    const current = new Map(foldersRef.current.map(({ folder }) => [folder.id, folder]));
    for (const [id, folder] of indexedFoldersRef.current) {
      if (!current.has(id)) {
        void runRef.current((indexer) => indexer.removeFolder(folder));
      }
    }
    indexedFoldersRef.current = current;
    void syncRef.current();
  }, [folderIds]);

  // Coming back after 30 seconds or more away syncs the index with other programs' changes.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    let leftAt: number | null = null;
    const leave = () => {
      leftAt ??= Date.now();
    };
    const come = () => {
      if (leftAt !== null && Date.now() - leftAt >= AWAY_BEFORE_SYNC_MS) {
        void syncRef.current();
      }
      leftAt = null;
    };
    const handleVisibility = () => (document.visibilityState === "hidden" ? leave() : come());
    window.addEventListener("blur", leave);
    window.addEventListener("focus", come);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", come);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isOpen]);

  // Unsaved edits are searched in place of the file; once saved, dropped, or closed, the file is read again.
  useEffect(() => {
    const timer = setTimeout(() => {
      const byId = new Map(foldersRef.current.map(({ folder }) => [folder.id, folder]));
      const dirty = new Map(buffers.filter((buffer) => buffer.isDirty).map((buffer) => [buffer.key, buffer]));
      for (const [key, previous] of bufferedRef.current) {
        const folder = byId.get(previous.folderId);
        if (!dirty.has(key) && folder) {
          void runRef.current((indexer) => indexer.refreshFile(folder, previous.path));
        }
      }
      for (const [key, buffer] of dirty) {
        const folder = byId.get(buffer.folderId);
        if (folder && bufferedRef.current.get(key)?.content !== buffer.content) {
          void runRef.current((indexer) => indexer.setBuffer(folder, buffer.path, buffer.content));
        }
      }
      bufferedRef.current = dirty;
    }, BUFFER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [buffers, folderIds]);

  useEffect(() => () => clearTimeout(flushTimerRef.current), []);

  const searchFolders = useMemo<SearchFolder[]>(
    () => folders.map(({ folder, name }) => ({ id: folder.id, name })),
    [folders],
  );
  const searchFoldersRef = useRef(searchFolders);
  searchFoldersRef.current = searchFolders;

  const search = useCallback(async (request: Omit<SearchRequest, "folders" | "now">) => {
    const engine = engineRef.current;
    if (!engine) {
      return null;
    }
    try {
      return await engine.port.search({ ...request, folders: searchFoldersRef.current, now: Date.now() });
    } catch {
      // The index's tasks notice the stopped worker and start it again.
      void runRef.current(() => Promise.reject(new Error("The search index stopped while searching.")));
      return null;
    }
  }, []);

  return {
    ...state,
    search,
    stopSearch: useCallback(() => engineRef.current?.port.stopSearch(), []),
    refresh: useCallback(() => void syncRef.current(), []),
    fileChanged: useCallback((folder, path) => void runRef.current((indexer) => indexer.refreshFile(folder, path)), []),
    moved: useCallback((folder, from, to) => void runRef.current((indexer) => indexer.moved(folder, from, to)), []),
    removed: useCallback((folder, path) => void runRef.current((indexer) => indexer.removed(folder, path)), []),
  };
}
