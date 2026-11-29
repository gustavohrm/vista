import type { FileResult } from "./match";

/** How the Search view orders its files. Relevance is the order a search returns them in. */
export type SearchSortKey = "relevance" | "name" | "modified" | "size" | "matches" | "created";

export interface SearchSort {
  key: SearchSortKey;
  isReversed: boolean;
}

export const DEFAULT_SEARCH_SORT: SearchSort = { key: "relevance", isReversed: false };

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const byPath = (a: FileResult, b: FileResult) => a.path.localeCompare(b.path) || a.folderId.localeCompare(b.folderId);

/**
 * Each key's own order, before reversing: names from A, and the largest, newest, or most first, as
 * someone sorting by them usually wants. Ties keep a stable order by path.
 */
const COMPARE: Record<Exclude<SearchSortKey, "relevance">, (a: FileResult, b: FileResult) => number> = {
  name: (a, b) => nameOf(a.path).localeCompare(nameOf(b.path)) || byPath(a, b),
  modified: (a, b) => b.modifiedAt - a.modifiedAt || byPath(a, b),
  size: (a, b) => b.size - a.size || byPath(a, b),
  matches: (a, b) => b.matches.length - a.matches.length || byPath(a, b),
  // A file whose creation time is unknown goes last.
  created: (a, b) => (b.createdAt ?? -Infinity) - (a.createdAt ?? -Infinity) || byPath(a, b),
};

/**
 * Orders the files a search found, without searching again.
 *
 * @param files - The files in relevance order, as a search returns them.
 * @param sort - The key and whether it is reversed.
 * @returns The files in the new order; the array passed is left as it is.
 */
export function sortResults(files: readonly FileResult[], { key, isReversed }: SearchSort): FileResult[] {
  const sorted = key === "relevance" ? [...files] : [...files].sort(COMPARE[key]);
  return isReversed ? sorted.reverse() : sorted;
}
