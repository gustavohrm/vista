import type { ViewMode } from "../ports";
import type { SearchReader } from "./search/readers";

/** The formats Vista opens in a view of their own. Any other text file opens raw, as plain text. */
export type FormatId = "markdown" | "csv" | "text";

/** Icon family used to represent a file in the explorer tree. */
export type FileIconCategory = "document" | "spreadsheet" | "data" | "image" | "code" | "generic";

/** Rendered presentations a file can have in enriched mode. */
export type EnrichedViewKind = "markdown" | "csv-table";

/** What presentations a file format offers. Formats with no raw form, such as PDF, set `hasRaw: false`. */
export interface ViewerDefinition {
  hasRaw: boolean;
  enriched?: EnrichedViewKind;
  /** Whether the enriched view edits the file, rather than only showing it. */
  isEnrichedEditable: boolean;
  defaultMode: ViewMode;
}

/**
 * One format, declared once: the explorer's icons, the viewers, and search all read this entry, so
 * they can't disagree about which files it covers.
 */
export interface FormatDefinition {
  id: FormatId;
  /** Lowercase, without a leading dot. */
  extensions: readonly string[];
  icon: FileIconCategory;
  viewer: ViewerDefinition;
  /**
   * Loads its search reader, the first time a file of the format is indexed, so a large library a
   * later format needs costs nothing in a workspace without that format.
   */
  loadReader: () => Promise<SearchReader>;
}

export const FORMATS: readonly FormatDefinition[] = [
  {
    id: "markdown",
    extensions: ["md", "markdown"],
    icon: "document",
    viewer: { hasRaw: true, enriched: "markdown", isEnrichedEditable: true, defaultMode: "enriched" },
    loadReader: async () => (await import("./search/read-markdown")).readMarkdown,
  },
  {
    id: "csv",
    extensions: ["csv"],
    icon: "spreadsheet",
    viewer: { hasRaw: true, enriched: "csv-table", isEnrichedEditable: true, defaultMode: "enriched" },
    loadReader: async () => (await import("./search/read-csv")).readCsv,
  },
  {
    id: "text",
    extensions: ["txt"],
    icon: "document",
    viewer: { hasRaw: true, isEnrichedEditable: false, defaultMode: "raw" },
    loadReader: async () => (await import("./search/readers")).readText,
  },
];

/** How a text file with no format entry opens: raw only. */
export const PLAIN_TEXT_VIEWER: ViewerDefinition = { hasRaw: true, isEnrichedEditable: false, defaultMode: "raw" };

const FORMAT_BY_EXTENSION: ReadonlyMap<string, FormatDefinition> = new Map(
  FORMATS.flatMap((format) => format.extensions.map((extension) => [extension, format] as const)),
);

/**
 * Finds the format an extension belongs to.
 *
 * @param extension - Normalized file extension, in any case.
 * @returns The format, or null for a file with no format entry.
 */
export function getFormat(extension: string): FormatDefinition | null {
  return FORMAT_BY_EXTENSION.get(extension.toLowerCase()) ?? null;
}
