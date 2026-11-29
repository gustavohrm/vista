import { getFileKind, normalizeExtension, type SupportedFileKind } from "../file-types";
import { decodeText } from "../text-codec";
import { contentField, fileFields, type SearchField } from "./fields";

/** A file as the index hands it to a reader. */
export interface SearchFile {
  /** The file's path in its folder, with `/` separators. */
  path: string;
  bytes: Uint8Array;
}

/**
 * What a reader made of a file: its fields, and whether it opens read-only, which its results say;
 * or that it is binary, which the index skips and counts as it would refuse to open it.
 */
export type SearchReading = { kind: "fields"; fields: SearchField[]; isReadOnly: boolean } | { kind: "binary" };

/**
 * Turns a file into fields. It runs in the index's worker, so it is a function of the file alone,
 * with no access to the window or the host.
 */
export type SearchReader = (file: SearchFile) => SearchReading;

/**
 * Each format's reader, loaded the first time a file of its format is indexed, so a large library a
 * later format needs costs nothing in a workspace without that format. A format with a viewer adds
 * its reader here in the same change.
 */
const READER_LOADERS: Readonly<Partial<Record<SupportedFileKind, () => Promise<SearchReader>>>> = {
  markdown: async () => (await import("./read-markdown")).readMarkdown,
  csv: async () => (await import("./read-csv")).readCsv,
  text: async () => readText,
};

/** The formats that have a reader, which the Filters panel's **Type** lists. */
export const SEARCHABLE_KINDS = Object.keys(READER_LOADERS) as SupportedFileKind[];

/**
 * Loads the reader for a file's format.
 *
 * @param path - The file's path, whose extension names its format.
 * @returns The format's reader, or null for a format with none, which the index skips.
 */
export async function loadSearchReader(path: string): Promise<SearchReader | null> {
  const load = READER_LOADERS[getFileKind(normalizeExtension(path))];
  return load ? load() : null;
}

/**
 * Decodes a text file as it would open, then turns its text into fields after its name, path, and
 * content. A file that isn't UTF-8 is read as it opens, with replacement characters, and marked
 * read-only.
 *
 * @param file - The file.
 * @param formatFields - The format's own fields, from the decoded text.
 * @returns The reading.
 */
export function readTextFile(file: SearchFile, formatFields: (text: string) => SearchField[]): SearchReading {
  const decoded = decodeText(file.bytes);
  if (decoded.kind === "binary") {
    return decoded;
  }
  return {
    kind: "fields",
    fields: [...fileFields(file.path), contentField(decoded.text), ...formatFields(decoded.text)],
    isReadOnly: decoded.kind === "read-only",
  };
}

/** A plain text file: its name, path, and content. */
export const readText: SearchReader = (file) => readTextFile(file, () => []);
