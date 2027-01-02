import { normalizeExtension } from "../file-types";
import { FORMATS, getFormat, type FormatId } from "../formats";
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

/** The formats that have a reader, which the Filters panel's **Type** lists. */
export const SEARCHABLE_KINDS: readonly FormatId[] = FORMATS.map((format) => format.id);

/**
 * Loads the reader for a file's format, which its entry in `formats.ts` names. A file with no format
 * is read as plain text, as it opens in the raw view.
 *
 * @param path - The file's path, whose extension names its format.
 * @returns The format's reader, or the plain text reader for a file with no format.
 */
export async function loadSearchReader(path: string): Promise<SearchReader> {
  const format = getFormat(normalizeExtension(path));
  return format ? format.loadReader() : readText;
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
