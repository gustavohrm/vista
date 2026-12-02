import type { ViewMode } from "../ports";
import { fitsTable } from "./csv";
import { getFileKind, normalizeExtension } from "./file-types";
import { splitFrontMatter } from "./search/front-matter";
import type { FrontMatterDisplay } from "./settings";

/** Rendered presentations a file can have in enriched mode. */
export type EnrichedViewKind = "markdown" | "csv-table";

/** What presentations a file format offers. Formats with no raw form, such as PDF, set `hasRaw: false`. */
export interface ViewerDefinition {
  hasRaw: boolean;
  enriched?: EnrichedViewKind;
  defaultMode: ViewMode;
}

const RAW_ONLY: ViewerDefinition = { hasRaw: true, defaultMode: "raw" };

const VIEWERS_BY_KIND: Readonly<Partial<Record<ReturnType<typeof getFileKind>, ViewerDefinition>>> = {
  markdown: { hasRaw: true, enriched: "markdown", defaultMode: "enriched" },
  csv: { hasRaw: true, enriched: "csv-table", defaultMode: "enriched" },
};

export function getViewer(extension: string): ViewerDefinition {
  return VIEWERS_BY_KIND[getFileKind(extension)] ?? RAW_ONLY;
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
