import {
  EMPTY_LOOK,
  isLookEmpty,
  parseStoredTables,
  serializeStoredTables,
  TABLES_STORAGE_KEY,
  type StoredTable,
  type TableLook,
} from "../domain/table";
import type { KeyValueStorage } from "./workspaces";

/** The most files whose look the device keeps; the least recently used is dropped first. */
export const MAX_STORED_TABLES = 500;

/** The store's key for a file: its folder and its path within it. */
export function tableKey(folderId: string, path: string): string {
  return `${folderId}/${path}`;
}

/** What the device keeps about each CSV file's table, in `vista.tables`. */
export interface TableStore {
  /** The file's look, which marks it used; the defaults when nothing is kept or the store can't be read. */
  read(key: string): TableLook;
  /** Keeps the file's look, or drops its entry when nothing differs from the defaults. */
  write(key: string, look: TableLook): void;
  /** Moves the entry of a file, or the entries of every file in a folder, renamed or moved in Vista. */
  move(change: { folderId: string; from: string; to: string }): void;
  /** Drops the entry of a deleted file, or of every file in a deleted folder. */
  remove(entry: { folderId: string; path: string }): void;
}

/**
 * Keeps each CSV file's alignments, widths, and wrapped columns on the device, as the CSV table
 * spec's "What the device keeps" defines. A store that can't be read or written leaves the table its
 * defaults; a store from another version of Vista is read as empty and never written over.
 *
 * @param options - Where the store is kept, and the clock that marks an entry used.
 */
export function createTableStore(options: { storage: KeyValueStorage; now: () => number }): TableStore {
  const { storage, now } = options;

  /** The entries, or null when the store can't be read or belongs to another version. */
  const load = (): Map<string, StoredTable> | null => {
    let text: string | null;
    try {
      text = storage.getItem(TABLES_STORAGE_KEY);
    } catch (err) {
      console.error("Failed to read the tables' looks:", err);
      return null;
    }
    // Another version's store is kept as it is; a damaged one holds nothing worth keeping.
    return text !== null && isOtherVersion(text) ? null : parseStoredTables(text);
  };

  const save = (files: Map<string, StoredTable>) => {
    const newest = [...files].sort(([, a], [, b]) => b.usedAt - a.usedAt).slice(0, MAX_STORED_TABLES);
    try {
      storage.setItem(TABLES_STORAGE_KEY, serializeStoredTables(new Map(newest)));
    } catch (err) {
      console.error("Failed to save the tables' looks:", err);
    }
  };

  const update = (change: (files: Map<string, StoredTable>) => boolean) => {
    const files = load();
    if (files && change(files)) {
      save(files);
    }
  };

  const isUnder = (key: string, prefix: string) => key === prefix || key.startsWith(`${prefix}/`);

  return {
    read(key) {
      const entry = load()?.get(key);
      if (!entry) {
        return EMPTY_LOOK;
      }
      update((files) => {
        files.set(key, { ...entry, usedAt: now() });
        return true;
      });
      return entry.look;
    },
    write(key, look) {
      update((files) => {
        if (isLookEmpty(look)) {
          return files.delete(key);
        }
        files.set(key, { usedAt: now(), look });
        return true;
      });
    },
    move({ folderId, from, to }) {
      const prefix = tableKey(folderId, from);
      update((files) => {
        const moved = [...files].filter(([key]) => isUnder(key, prefix));
        for (const [key, entry] of moved) {
          files.delete(key);
          files.set(tableKey(folderId, to) + key.slice(prefix.length), entry);
        }
        return moved.length > 0;
      });
    },
    remove({ folderId, path }) {
      const prefix = tableKey(folderId, path);
      update((files) => {
        const removed = [...files.keys()].filter((key) => isUnder(key, prefix));
        removed.forEach((key) => files.delete(key));
        return removed.length > 0;
      });
    },
  };
}

function isOtherVersion(text: string): boolean {
  try {
    const version: unknown = (JSON.parse(text) as { version?: unknown } | null)?.version;
    return typeof version === "number" && version !== 1;
  } catch {
    return false;
  }
}
