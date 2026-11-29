import { fileFields, type SearchField } from "./fields";

/**
 * The most field text the index holds, counted as JavaScript stores it, two bytes per UTF-16 code
 * unit. Like the CSV table's limit, it is a constant, not a setting: it protects the window.
 */
export const MAX_INDEX_TEXT_BYTES = 256 * 1024 * 1024;

const BYTES_PER_CODE_UNIT = 2;

/** Why a file was left out of the index, which the Search view's footer counts. */
export type SkipReason = "too-large" | "binary" | "no-reader" | "unreadable" | "over-memory";

/** A file as the index holds it. */
export interface IndexedFile {
  folderId: string;
  /** The file's path in its folder, with `/` separators. */
  path: string;
  size: number;
  modifiedAt: number;
  /** When the file was created, where the host knows; null where it doesn't, as in the browser. */
  createdAt: number | null;
  fields: SearchField[];
  isReadOnly: boolean;
}

/** How many files the index holds and skipped, and how much text it holds. */
export interface IndexCounts {
  files: number;
  skipped: Record<SkipReason, number>;
  textBytes: number;
}

/**
 * Every indexed file's fields, size, and dates, kept in memory, and the files left out with why.
 * A file is held under its folder and path, so indexing it again replaces it.
 */
export class SearchIndex {
  readonly #files = new Map<string, IndexedFile & { textBytes: number }>();
  readonly #skipped = new Map<string, { folderId: string; path: string; reason: SkipReason }>();
  #textBytes = 0;
  readonly #skippedBy: Record<SkipReason, number> = {
    "too-large": 0,
    binary: 0,
    "no-reader": 0,
    unreadable: 0,
    "over-memory": 0,
  };

  /**
   * Holds a file, replacing what was held for it. A file whose text would take the index past
   * `MAX_INDEX_TEXT_BYTES` is left out and counted instead.
   *
   * @returns Whether the file is held.
   */
  put(file: IndexedFile): boolean {
    this.#forget(file.folderId, file.path);
    const textBytes = file.fields.reduce((total, field) => total + field.text.length * BYTES_PER_CODE_UNIT, 0);
    if (this.#textBytes + textBytes > MAX_INDEX_TEXT_BYTES) {
      this.skip(file.folderId, file.path, "over-memory");
      return false;
    }
    this.#files.set(keyOf(file.folderId, file.path), { ...file, textBytes });
    this.#textBytes += textBytes;
    return true;
  }

  /** Leaves a file out, with the reason the footer counts, dropping what was held for it. */
  skip(folderId: string, path: string, reason: SkipReason): void {
    this.#forget(folderId, path);
    this.#skipped.set(keyOf(folderId, path), { folderId, path, reason });
    this.#skippedBy[reason] += 1;
  }

  /** Drops a file, or a directory and everything in it. */
  remove(folderId: string, path: string): void {
    for (const entry of this.#entries(folderId)) {
      if (isAtOrInside(entry.path, path)) {
        this.#forget(folderId, entry.path);
      }
    }
  }

  /** Moves a file, or a directory and everything in it, keeping what was read from them. */
  move(folderId: string, from: string, to: string): void {
    for (const entry of this.#entries(folderId)) {
      if (!isAtOrInside(entry.path, from)) {
        continue;
      }
      const path = to + entry.path.slice(from.length);
      const file = this.#files.get(keyOf(folderId, entry.path));
      const skipped = this.#skipped.get(keyOf(folderId, entry.path));
      this.#forget(folderId, entry.path);
      if (file) {
        // Its name and path are fields, so they change with it; what was read from the file doesn't.
        this.put({ ...file, path, fields: file.fields.map((field) => renamed(field, path)) });
      } else if (skipped) {
        this.skip(folderId, path, skipped.reason);
      }
    }
  }

  /** Drops every file of a folder, as when it leaves the workspace. */
  removeFolder(folderId: string): void {
    for (const entry of this.#entries(folderId)) {
      this.#forget(folderId, entry.path);
    }
  }

  /** Drops every file of a folder that is not among `paths`, as after listing the folder again. */
  keepOnly(folderId: string, paths: ReadonlySet<string>): void {
    for (const entry of this.#entries(folderId)) {
      if (!paths.has(entry.path)) {
        this.#forget(folderId, entry.path);
      }
    }
  }

  get(folderId: string, path: string): IndexedFile | undefined {
    return this.#files.get(keyOf(folderId, path));
  }

  files(): IterableIterator<IndexedFile> {
    return this.#files.values();
  }

  /** The names of the readers' fields the held files have, which are filter keys; not `name` or `path`. */
  fieldNames(): Set<string> {
    const names = new Set<string>();
    for (const file of this.#files.values()) {
      for (const field of file.fields) {
        if (field.start !== null) {
          names.add(field.name);
        }
      }
    }
    return names;
  }

  counts(): IndexCounts {
    return { files: this.#files.size, skipped: { ...this.#skippedBy }, textBytes: this.#textBytes };
  }

  /** A copy of the folder's held and skipped files, so a caller can drop them while going through it. */
  #entries(folderId: string): { path: string }[] {
    return [...this.#files.values(), ...this.#skipped.values()].filter((entry) => entry.folderId === folderId);
  }

  #forget(folderId: string, path: string): void {
    const key = keyOf(folderId, path);
    const held = this.#files.get(key);
    if (held) {
      this.#textBytes -= held.textBytes;
      this.#files.delete(key);
    }
    const skipped = this.#skipped.get(key);
    if (skipped) {
      this.#skippedBy[skipped.reason] -= 1;
      this.#skipped.delete(key);
    }
  }
}

function keyOf(folderId: string, path: string): string {
  return `${folderId}\u0000${path}`;
}

function isAtOrInside(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

/** The file's own `name` and `path` fields, which have no start, unlike a front-matter key of the same name. */
function renamed(field: SearchField, path: string): SearchField {
  if (field.start !== null) {
    return field;
  }
  return fileFields(path).find((fileField) => fileField.name === field.name) ?? field;
}
