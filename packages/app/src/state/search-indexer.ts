import { getFileKind, normalizeExtension } from "../domain/file-types";
import type { IndexRequest } from "../domain/search/index-requests";
import type { IndexCounts } from "../domain/search/search-index";
import {
  type FileStat,
  WorkspaceError,
  type WorkspaceCapability,
  type WorkspaceFolder,
  type WorkspaceNode,
} from "../ports";

/** The most files read at once while indexing, the native host's limit for a scan. */
export const MAX_CONCURRENT_READS = 16;

/** Sends a request to the index's worker and resolves with the index's counts after it. */
export interface IndexPort {
  send(request: IndexRequest): Promise<IndexCounts>;
}

/** How far a sync has come, for `Indexing 1,204 of 5,000 files…`. */
export interface IndexProgress {
  done: number;
  total: number;
}

export interface SyncResult {
  /** Folders that couldn't be listed, which the footer counts as not searched. */
  unreachableFolders: number;
  counts: IndexCounts | null;
}

export interface SearchIndexer {
  /**
   * Lists the folders, then reads again only the files that are new or whose size or modification
   * time changed, and drops the ones that are gone. It builds the index at first and brings it up
   * to date after other programs' changes, on focus and on Refresh.
   */
  sync(folders: readonly WorkspaceFolder[], onProgress?: (progress: IndexProgress) => void): Promise<SyncResult>;
  /** Reads a file again from disk, after Vista saved or created it, or its unsaved edits were dropped. */
  refreshFile(folder: WorkspaceFolder, path: string): Promise<void>;
  /** Indexes a file's unsaved edits in place of the file on disk, so results match what the user sees. */
  setBuffer(folder: WorkspaceFolder, path: string, text: string): Promise<void>;
  /** Follows a file or directory Vista moved or renamed. */
  moved(folder: WorkspaceFolder, from: string, to: string): Promise<void>;
  /** Drops a file or directory Vista deleted. */
  removed(folder: WorkspaceFolder, path: string): Promise<void>;
  /** Drops a folder that left the workspace. */
  removeFolder(folder: WorkspaceFolder): Promise<void>;
}

export interface SearchIndexerOptions {
  workspace: WorkspaceCapability;
  index: IndexPort;
  /** The **Largest file to open (MB)** setting, in bytes, read at each use so a change applies at once. */
  maxBytes: () => number;
}

/**
 * Keeps the index's worker up to date with the workspace. It reads through the host here, in the
 * window, since hosts aren't reachable from a worker, and hands the bytes to the worker to read.
 */
export function createSearchIndexer({ workspace, index, maxBytes }: SearchIndexerOptions): SearchIndexer {
  /**
   * The version each file was indexed or skipped at, and whether it was over the size limit, so a
   * sync reads only what changed or what a new limit lets in or leaves out.
   */
  const indexed = new Map<string, { stat: FileStat; isTooLarge: boolean }>();
  /** Files indexed from unsaved edits, which a sync leaves alone. */
  const buffered = new Set<string>();
  /**
   * When Vista last changed each file, directory, or folder (keyed by its id), counted in `writes`,
   * so a sync doesn't drop a file written after it listed, and a read a later change overtook is dropped.
   */
  const writtenAt = new Map<string, number>();
  let writes = 0;
  const wrote = (key: string) => {
    writes += 1;
    writtenAt.set(key, writes);
  };
  /** How many syncs run now, and whether Vista moved something during one, which its listing may miss. */
  let syncs = 0;
  let isMovedDuringSync = false;

  /** Whether Vista changed the file, a directory holding it, or its folder after write `since`. */
  function isChangedSince(folder: WorkspaceFolder, path: string, since: number): boolean {
    if ((writtenAt.get(folder.id) ?? 0) > since) {
      return true;
    }
    for (let at = path; ; at = at.slice(0, at.lastIndexOf("/"))) {
      if ((writtenAt.get(keyOf(folder, at)) ?? 0) > since) {
        return true;
      }
      if (!at.includes("/")) {
        return false;
      }
    }
  }

  /**
   * Indexes a file from disk, unless Vista changed it after write `since`, before or during the read,
   * so an older read never lands after a newer change.
   */
  async function indexFile(
    folder: WorkspaceFolder,
    path: string,
    known: FileStat | null,
    since: number,
  ): Promise<void> {
    const key = keyOf(folder, path);
    // Unsaved edits stay in place of the disk's text.
    const isCurrent = () => !buffered.has(key) && !isChangedSince(folder, path, since);
    if (!isCurrent()) {
      return;
    }
    const stat = known ?? (await workspace.stat(folder, path));
    if (!isCurrent()) {
      return;
    }
    if (stat === null) {
      indexed.delete(key);
      await index.send({ type: "remove", folderId: folder.id, path });
      return;
    }
    if (stat.size > maxBytes()) {
      indexed.set(key, { stat, isTooLarge: true });
      await index.send({ type: "skip-too-large", folderId: folder.id, path });
      return;
    }
    const contents = await workspace.readFile(folder, path);
    if (!isCurrent()) {
      return;
    }
    indexed.set(key, { stat: contents.stat, isTooLarge: false });
    await index.send({ type: "index", folderId: folder.id, path, bytes: contents.bytes, ...versionOf(contents.stat) });
  }

  /**
   * Indexes a file, treating one that vanished as not there, and skipping one that can't be read,
   * with a warning, so the footer counts it.
   */
  async function indexOrDrop(
    folder: WorkspaceFolder,
    path: string,
    known: FileStat | null,
    since: number,
  ): Promise<void> {
    try {
      await indexFile(folder, path, known, since);
    } catch (error) {
      const key = keyOf(folder, path);
      if (buffered.has(key) || isChangedSince(folder, path, since)) {
        return;
      }
      indexed.delete(key);
      if (error instanceof WorkspaceError && error.kind === "not-found") {
        await index.send({ type: "remove", folderId: folder.id, path });
      } else {
        console.warn("Failed to index a file:", error);
        await index.send({ type: "skip-unreadable", folderId: folder.id, path });
      }
    }
  }

  async function syncOnce(
    folders: readonly WorkspaceFolder[],
    onProgress?: (progress: IndexProgress) => void,
  ): Promise<SyncResult> {
    const startedAt = writes;
    const listings = await Promise.all(folders.map(async (folder) => ({ folder, listing: await listFiles(folder) })));
    const files = listings.flatMap(({ folder, listing }) => (listing?.files ?? []).map((path) => ({ folder, path })));
    let done = 0;
    onProgress?.({ done, total: files.length });
    await forEachLimited(files, MAX_CONCURRENT_READS, async ({ folder, path }) => {
      const key = keyOf(folder, path);
      if (!buffered.has(key) && !isChangedSince(folder, path, startedAt)) {
        const stat = await workspace.stat(folder, path).catch(() => null);
        const known = indexed.get(key);
        if (
          stat === null ||
          known === undefined ||
          !sameVersion(known.stat, stat) ||
          known.isTooLarge !== stat.size > maxBytes()
        ) {
          await indexOrDrop(folder, path, stat, startedAt);
        }
      }
      done += 1;
      onProgress?.({ done, total: files.length });
    });
    // A folder that left while this pass ran keeps nothing; its removal dropped it.
    const current = listings.filter(({ folder }) => (writtenAt.get(folder.id) ?? 0) <= startedAt);
    const listed = current.flatMap(({ folder, listing }) => (listing === null ? [] : [{ folder, listing }]));
    const answers = await Promise.all(
      listed.map(({ folder, listing }) => {
        const present = new Set(listing.files);
        // Keeps what the listing can't show is gone: files with unsaved edits, files Vista wrote
        // after the listing started, and files inside directories that couldn't be listed.
        for (const key of [...indexed.keys(), ...buffered]) {
          const path = pathOf(folder, key);
          if (
            path !== null &&
            (buffered.has(key) ||
              (writtenAt.get(key) ?? 0) > startedAt ||
              listing.unreadable.some((directory) => isAtOrInside(path, directory)))
          ) {
            present.add(path);
          }
        }
        forgetMissing(folder, present);
        return index.send({ type: "keep-only", folderId: folder.id, paths: [...present] });
      }),
    );
    const unreadable = listed.reduce((total, { listing }) => total + listing.unreadable.length, 0);
    return { unreachableFolders: current.length - listed.length + unreadable, counts: answers.at(-1) ?? null };
  }

  async function listFiles(folder: WorkspaceFolder): Promise<Listing | null> {
    try {
      return listingOf(await workspace.readTree(folder));
    } catch (error) {
      console.warn("Failed to list a folder to index:", error);
      return null;
    }
  }

  return {
    async sync(targets, onProgress) {
      const startedAt = writes;
      syncs += 1;
      try {
        let result: SyncResult;
        do {
          isMovedDuringSync = false;
          // A folder that left during the sync isn't listed again, so its files don't come back.
          const folders = targets.filter((folder) => (writtenAt.get(folder.id) ?? 0) <= startedAt);
          // oxlint-disable-next-line eslint/no-await-in-loop -- a pass after a move lists what the last one missed
          result = await syncOnce(folders, onProgress);
        } while (isMovedDuringSync);
        return result;
      } finally {
        syncs -= 1;
      }
    },

    async refreshFile(folder, path) {
      buffered.delete(keyOf(folder, path));
      wrote(keyOf(folder, path));
      await indexOrDrop(folder, path, null, writes);
    },

    async setBuffer(folder, path, text) {
      const key = keyOf(folder, path);
      buffered.add(key);
      wrote(key);
      const bytes = new TextEncoder().encode(text);
      const known = indexed.get(key);
      await index.send({
        type: "index",
        folderId: folder.id,
        path,
        bytes,
        size: bytes.length,
        modifiedAt: known?.stat.modifiedAt ?? 0,
        createdAt: null,
      });
    },

    async moved(folder, from, to) {
      const changesFormat = getFileKind(normalizeExtension(from)) !== getFileKind(normalizeExtension(to));
      for (const [oldKey, newKey] of movedKeys(folder, indexed.keys(), from, to)) {
        indexed.set(newKey, indexed.get(oldKey)!);
        indexed.delete(oldKey);
      }
      for (const [oldKey, newKey] of movedKeys(folder, buffered, from, to)) {
        buffered.add(newKey);
        buffered.delete(oldKey);
      }
      for (const [key] of movedKeys(folder, [...indexed.keys(), ...buffered], to, to)) {
        wrote(key);
      }
      // A read of either path still running is out of date now, and a running sync may have listed
      // the old paths, so it lists again once it is done.
      wrote(keyOf(folder, from));
      wrote(keyOf(folder, to));
      isMovedDuringSync = syncs > 0;
      if (changesFormat && indexed.has(keyOf(folder, to))) {
        // A file renamed to another format is read by that format's reader, or no longer indexed.
        await index.send({ type: "remove", folderId: folder.id, path: from });
        await this.refreshFile(folder, to);
        return;
      }
      await index.send({ type: "move", folderId: folder.id, from, to });
    },

    async removed(folder, path) {
      for (const [key] of movedKeys(folder, [...indexed.keys(), ...buffered], path, path)) {
        indexed.delete(key);
        buffered.delete(key);
        writtenAt.delete(key);
      }
      wrote(keyOf(folder, path));
      await index.send({ type: "remove", folderId: folder.id, path });
    },

    async removeFolder(folder) {
      forgetMissing(folder, new Set());
      wrote(folder.id);
      await index.send({ type: "remove-folder", folderId: folder.id });
    },
  };

  function forgetMissing(folder: WorkspaceFolder, present: ReadonlySet<string>): void {
    for (const key of [...indexed.keys(), ...buffered]) {
      const path = pathOf(folder, key);
      if (path !== null && !present.has(path)) {
        indexed.delete(key);
        buffered.delete(key);
        writtenAt.delete(key);
      }
    }
  }
}

/** A folder's files, and the directories in it that couldn't be listed. */
interface Listing {
  files: string[];
  unreadable: string[];
}

/** Each key at or inside `from` in the folder, with the key it has once moved to `to`. */
function movedKeys(folder: WorkspaceFolder, keys: Iterable<string>, from: string, to: string): [string, string][] {
  return Array.from(keys).flatMap((key): [string, string][] => {
    const path = pathOf(folder, key);
    return path !== null && isAtOrInside(path, from) ? [[key, keyOf(folder, to + path.slice(from.length))]] : [];
  });
}

function keyOf(folder: WorkspaceFolder, path: string): string {
  return `${folder.id}\u0000${path}`;
}

/** The path of a key in the folder, or null for a key of another folder. */
function pathOf(folder: WorkspaceFolder, key: string): string | null {
  const prefix = `${folder.id}\u0000`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

function isAtOrInside(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

function sameVersion(a: FileStat, b: FileStat): boolean {
  return a.size === b.size && a.modifiedAt === b.modifiedAt;
}

function versionOf(stat: FileStat): { size: number; modifiedAt: number; createdAt: null } {
  // Hosts don't report a creation time yet; the `created:` filter adds it to the host contract.
  return { size: stat.size, modifiedAt: stat.modifiedAt, createdAt: null };
}

function listingOf(nodes: readonly WorkspaceNode[], listing: Listing = { files: [], unreadable: [] }): Listing {
  for (const node of nodes) {
    if (node.kind === "file") {
      listing.files.push(node.path);
    } else if (node.isUnreadable) {
      listing.unreadable.push(node.path);
    } else {
      listingOf(node.children ?? [], listing);
    }
  }
  return listing;
}

/** Runs `task` over `items`, at most `limit` at a time. */
async function forEachLimited<T>(items: readonly T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < items.length) {
      const item = items[next]!;
      next += 1;
      // oxlint-disable-next-line eslint/no-await-in-loop -- each runner takes the next item once its last is done
      await task(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}
