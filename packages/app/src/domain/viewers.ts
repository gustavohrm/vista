import type { ViewMode } from "../ports";
import { fitsTable } from "./csv";
import { normalizeExtension } from "./file-types";
import { getFormat, PLAIN_TEXT_VIEWER, type ViewerDefinition } from "./formats";
import { splitFrontMatter } from "./search/front-matter";
import type { FrontMatterDisplay } from "./settings";

export type { EnrichedViewKind, ViewerDefinition } from "./formats";

/**
 * What views a file offers, from its format's entry; a file with no format opens raw, as plain text.
 *
 * @param extension - Normalized file extension.
 */
export function getViewer(extension: string): ViewerDefinition {
  return getFormat(extension)?.viewer ?? PLAIN_TEXT_VIEWER;
}

/**
 * Whether a file's enriched view can show its content: a format with one, and for a CSV, a file the
 * table can show.
 */
export function canShowEnriched(extension: string, content: string): boolean {
  const { enriched } = getViewer(extension);
  return enriched !== undefined && (enriched !== "csv-table" || fitsTable(content));
}

/**
 * Resolves a requested mode to one the format supports, so a tab never shows a view its format lacks.
 * Given the content, it also keeps a CSV too large for the table in the raw view.
 */
export function resolveViewMode(extension: string, requested: ViewMode, content?: string): ViewMode {
  const viewer = getViewer(extension);
  if (requested === "enriched" && viewer.enriched && (content === undefined || canShowEnriched(extension, content))) {
    return "enriched";
  }
  return viewer.hasRaw ? "raw" : "enriched";
}

/**
 * Whether a file opens in the raw view rather than its format's default: a Markdown note that starts
 * with front matter, when the user chose to edit front matter there.
 *
 * @param name - The file's name.
 * @param content - The file's text.
 * @param frontMatter - How the user chose to show front matter.
 */
export function opensRaw(name: string, content: string, frontMatter: FrontMatterDisplay): boolean {
  return (
    frontMatter === "raw" &&
    getViewer(normalizeExtension(name)).enriched === "markdown" &&
    splitFrontMatter(content) !== null
  );
}
