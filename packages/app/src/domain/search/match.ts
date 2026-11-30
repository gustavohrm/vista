import { getFileKind } from "../file-types";
import { createTextLocator, type SearchField, type SearchLocation } from "./fields";
import { foldNeedle, foldText, originalSpan, type FoldedText } from "./fold";
import type { ParsedQuery, QueryFilter, QueryTerm, SizeRange, TimeRange } from "./query";
import type { IndexedFile } from "./search-index";

/** The most matches a search lists; past it, the view says to narrow the search. */
export const MAX_RESULT_MATCHES = 10_000;

/**
 * How much of the line before a match its row shows at most, as whole words, so a column about
 * 250px wide shows the match with the words that lead to it.
 */
const PREVIEW_BEFORE = 24;
/** How much of the line after a match its row keeps, which the row's width trims further. */
const PREVIEW_AFTER = 200;

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;
const LINE_BREAK = /\r\n|\r|\n/g;

/** The toggles beside the search field, which apply to the whole query. */
export interface MatchOptions {
  isMatchCase: boolean;
  isWholeWord: boolean;
}

/** A workspace folder, which `in:` names. */
export interface SearchFolder {
  id: string;
  name: string;
}

/** A match's line, trimmed to the whole words in about 24 characters before the match, with where the match lies in it. */
export interface MatchPreview {
  text: string;
  from: number;
  to: number;
  /** Whether the line goes on before `text`, for an ellipsis. */
  isTrimmed: boolean;
}

export interface FieldMatch {
  field: string;
  /** Where the match lies in the file; null in `name` and `path`, which are not in the file. */
  location: SearchLocation | null;
  /** The match's offset and length in the field's text. */
  offset: number;
  length: number;
  isReplaceable: boolean;
  /** Whether the match starts and ends at word boundaries, which weighs more in relevance. */
  isWholeWord: boolean;
  preview: MatchPreview;
}

export interface FileResult {
  folderId: string;
  path: string;
  size: number;
  modifiedAt: number;
  createdAt: number | null;
  isReadOnly: boolean;
  /** Ordered as in the file: `name` and `path` first, then by location. */
  matches: FieldMatch[];
  score: number;
}

export type SearchOutcome =
  | { kind: "results"; files: FileResult[]; matchCount: number; isTruncated: boolean }
  /** The Regular expression toggle's pattern isn't valid; nothing is searched. */
  | { kind: "invalid-regex" };

/** Finds a needle in a field's text: each match's offset and length in the original text. */
type Finder = (field: SearchField) => { offset: number; length: number }[];

/**
 * Leaves the files that pass the filters on what a file is, rather than on its text: `in:`, `type:`,
 * `modified:`, `created:`, and `size:`. Text filters pass here; `searchFiles` applies them.
 *
 * @param files - The indexed files, all of them, since `in:` reads a path only one folder has.
 * @param filters - The query's filters.
 * @param folders - The workspace's folders, for `in:`.
 * @returns The files that pass.
 */
export function filterFiles(
  files: Iterable<IndexedFile>,
  filters: readonly QueryFilter[],
  folders: readonly SearchFolder[],
): IndexedFile[] {
  const all = [...files];
  const places = resolveFolders(all, filters, folders);
  return all.filter((file) => filters.every((filter) => matchesFileFilter(file, filter, places)));
}

/** Whether a filter is on what a file is, which `filterFiles` applies, rather than on its text. */
export function isFileFilter(filter: QueryFilter): boolean {
  return filter.key !== "field" && filter.key !== "name" && filter.key !== "path";
}

/**
 * Searches indexed files for a query, as `docs/specs/search.md`, "The query", "Filters", and
 * "Results", describe: every word in any field, filters narrowing the files, and a relevance score.
 *
 * @param files - The indexed files, in any order.
 * @param query - The parsed query.
 * @param context - The toggles, the workspace's folders, for `in:`, and the most matches to list,
 *   `MAX_RESULT_MATCHES` unless a search split into parts lists fewer in a later part.
 * @returns The matching files, by relevance, with their matches.
 */
export function searchFiles(
  files: Iterable<IndexedFile>,
  query: ParsedQuery,
  context: MatchOptions & { folders: readonly SearchFolder[]; maxMatches?: number },
): SearchOutcome {
  const maxMatches = context.maxMatches ?? MAX_RESULT_MATCHES;
  let pattern: RegExp | null = null;
  if (query.pattern !== null) {
    pattern = createPattern(query.pattern, context);
    if (pattern === null) {
      return { kind: "invalid-regex" };
    }
  }
  const passing = filterFiles(files, query.filters, context.folders);
  const included = query.terms.filter((term) => !term.isExcluded).map((term) => literalFinder(term, context));
  const excluded = query.terms.filter((term) => term.isExcluded).map((term) => literalFinder(term, context));
  const required: Finder[] = pattern === null ? included : [regexFinder(pattern)];
  const fieldFilters = query.filters.flatMap((filter) =>
    filter.key === "field" || filter.key === "name" || filter.key === "path"
      ? [
          {
            field: filter.key === "field" ? filter.field : filter.key,
            finders: filter.values.map((value) => literalFinder({ text: value, isPhrase: true }, context)),
            isExcluded: filter.isExcluded,
          },
        ]
      : [],
  );

  const results: FileResult[] = [];
  let matchCount = 0;
  for (const file of passing) {
    if (excluded.some((finder) => file.fields.some((field) => finder(field).length > 0))) {
      continue;
    }
    const termMatches: FieldMatch[] = [];
    const isFound = required.every((finder) => collect(file.fields, finder, termMatches));
    const filterMatches: FieldMatch[] = [];
    const isFiltered = fieldFilters.every(({ field, finders, isExcluded }) => {
      // A field's key is matched without case, as the query's parser reads it.
      const named = file.fields.filter((candidate) => candidate.name.toLowerCase() === field.toLowerCase());
      if (isExcluded) {
        return !finders.some((finder) => named.some((candidate) => finder(candidate).length > 0));
      }
      return finders.map((finder) => collect(named, finder, filterMatches)).some(Boolean);
    });
    if (!isFound || !isFiltered) {
      continue;
    }
    // A word in the file's folders is listed only when nothing else in the file matches: the row
    // already shows the folders, and every file in a folder would otherwise list it again. A
    // `path:` filter's match is kept, since the query asks for it.
    const isElsewhere = [...termMatches, ...filterMatches].some((match) => match.field !== "path");
    const found = [
      ...(isElsewhere ? termMatches.filter((match) => match.field !== "path") : termMatches),
      ...filterMatches,
    ];
    const merged = mergeSameMatches(found, file.path);
    if (merged.length > 0 && matchCount >= maxMatches) {
      // A match past the limit, so some are left out.
      return { kind: "results", files: sortByRelevance(results), matchCount, isTruncated: true };
    }
    const matches = merged.slice(0, maxMatches - matchCount);
    matchCount += matches.length;
    results.push({
      folderId: file.folderId,
      path: file.path,
      size: file.size,
      modifiedAt: file.modifiedAt,
      createdAt: file.createdAt,
      isReadOnly: file.isReadOnly,
      matches,
      score: scoreOf(matches),
    });
    if (matches.length < merged.length) {
      return { kind: "results", files: sortByRelevance(results), matchCount, isTruncated: true };
    }
  }
  return { kind: "results", files: sortByRelevance(results), matchCount, isTruncated: false };
}

/** Adds a finder's matches in the fields to `found`, and returns whether there were any. */
function collect(fields: readonly SearchField[], finder: Finder, found: FieldMatch[]): boolean {
  let isAny = false;
  for (const field of fields) {
    const spans = finder(field);
    if (spans.length === 0) {
      continue;
    }
    isAny = true;
    const locate = field.start?.kind === "text" ? createTextLocator(field.text) : null;
    for (const { offset, length } of spans) {
      found.push({
        field: field.name,
        location: locationOf(field, locate, offset),
        offset,
        length,
        isReplaceable: field.isReplaceable,
        isWholeWord: isWholeWordAt(field.text, offset, offset + length),
        preview: previewOf(field.text, offset, length),
      });
    }
  }
  return isAny;
}

function locationOf(
  field: SearchField,
  locate: ReturnType<typeof createTextLocator> | null,
  offset: number,
): SearchLocation | null {
  if (field.start === null || field.start.kind !== "text" || locate === null) {
    return field.start;
  }
  if (!field.isReplaceable && field.text.includes('"')) {
    // A quoted CSV header cell's `""` reads as `"`, so its offsets stop matching the file's text
    // there; the match opens at the cell's start, as the spec says.
    return field.start;
  }
  const { line, column } = locate(offset);
  return line === 1
    ? { kind: "text", line: field.start.line, column: field.start.column + column - 1 }
    : { kind: "text", line: field.start.line + line - 1, column };
}

/**
 * The line around a match, from the whole words in about 24 characters before it; a single word
 * longer than that is cut. It looks only that far around the match, so a file with many matches
 * isn't scanned from its start for each.
 */
function previewOf(text: string, offset: number, length: number): MatchPreview {
  let start = offset;
  while (start > 0 && offset - start < PREVIEW_BEFORE && !isLineBreak(text.charCodeAt(start - 1))) {
    start -= 1;
  }
  if (start > 0 && !isLineBreak(text.charCodeAt(start - 1)) && !/\s/u.test(text.charAt(start - 1))) {
    // Cut inside a word: start at the next word, when one starts before the match.
    const space = text.slice(start, offset).search(/\s/u);
    if (space !== -1) {
      start += space;
      while (start < offset && /\s/u.test(text.charAt(start))) {
        start += 1;
      }
    }
  }
  let end = offset + length;
  while (end < text.length && end - offset - length < PREVIEW_AFTER && !isLineBreak(text.charCodeAt(end))) {
    end += 1;
  }
  return {
    text: text.slice(start, end),
    from: offset - start,
    to: offset - start + length,
    isTrimmed: start > 0 && !isLineBreak(text.charCodeAt(start - 1)),
  };
}

function isLineBreak(code: number): boolean {
  return code === 10 || code === 13;
}

/**
 * Keeps one of the matches that are the same text in the file, such as a heading's word found in
 * both `heading` and `content`: the one in the field that weighs most, whose label says why the file
 * matched, so the match is listed, weighed, and replaced once. A word in the file's name is
 * listed under Name and not again under Path.
 */
function mergeSameMatches(found: readonly FieldMatch[], path: string): FieldMatch[] {
  // A match in the path's file name is the `name` match again; only the folders part counts as `path`.
  const nameStart = path.lastIndexOf("/") + 1;
  const names = new Set(
    found.filter((match) => match.field === "name").map((match) => `${match.offset}:${match.length}`),
  );
  const isNameAgain = (match: FieldMatch) =>
    match.field === "path" && match.offset >= nameStart && names.has(`${match.offset - nameStart}:${match.length}`);
  const kept = new Map<string, FieldMatch>();
  const unplaced: FieldMatch[] = [];
  for (const match of found) {
    if (isNameAgain(match)) {
      continue;
    }
    if (match.location?.kind !== "text") {
      unplaced.push(match);
      continue;
    }
    const key = `${match.location.line}:${match.location.column}:${match.length}`;
    const current = kept.get(key);
    if (current === undefined) {
      kept.set(key, match);
    } else {
      // The match is replaced once, where any of its fields can replace it, as a CSV header's cell
      // is replaced through the file's content.
      const heavier = fieldWeight(match.field) > fieldWeight(current.field) ? match : current;
      kept.set(key, { ...heavier, isReplaceable: match.isReplaceable || current.isReplaceable });
    }
  }
  const unique = new Map(unplaced.map((match) => [`${match.field}:${match.offset}:${match.length}`, match]));
  return [...unique.values(), ...[...kept.values()].toSorted(byLocation)];
}

function byLocation(a: FieldMatch, b: FieldMatch): number {
  const first = a.location as { line: number; column: number };
  const second = b.location as { line: number; column: number };
  return first.line - second.line || first.column - second.column;
}

/** `name` and `title` above `heading` and `tag`, above other fields, above `content`. */
function fieldWeight(field: string): number {
  switch (field) {
    case "name":
    case "title":
      return 8;
    case "heading":
    case "tag":
      return 4;
    case "content":
      return 1;
    default:
      return 2;
  }
}

/**
 * Weighs each match by its field, and a whole-word match above a part of a word. A field's score
 * grows with its matches less than in proportion, so fifty matches in the body don't bury one in
 * the title.
 */
function scoreOf(matches: readonly FieldMatch[]): number {
  const byField = new Map<string, number[]>();
  for (const match of matches) {
    const values = byField.get(match.field) ?? [];
    values.push(fieldWeight(match.field) * (match.isWholeWord ? 2 : 1));
    byField.set(match.field, values);
  }
  let score = 0;
  for (const values of byField.values()) {
    const mean = values.reduce((total, value) => total + value, 0) / values.length;
    score += mean * (1 + Math.log2(values.length));
  }
  return score;
}

/** Sorts results by relevance, then by path, as the view shows them before the user sorts. */
export function sortByRelevance(results: readonly FileResult[]): FileResult[] {
  return results.toSorted((a, b) => b.score - a.score || a.path.localeCompare(b.path));
}

function literalFinder(term: Pick<QueryTerm, "text" | "isPhrase">, options: MatchOptions): Finder {
  const needle = foldNeedle(term.isPhrase ? term.text.replace(/\s+/gu, " ") : term.text, options.isMatchCase);
  const foldedFields = new WeakMap<SearchField, FoldedText>();
  return (field) => {
    if (needle === "") {
      return [];
    }
    let folded = foldedFields.get(field);
    if (folded === undefined) {
      folded = foldText(field.text, options.isMatchCase);
      foldedFields.set(field, folded);
    }
    const spans: { offset: number; length: number }[] = [];
    for (let at = folded.text.indexOf(needle); at !== -1; at = folded.text.indexOf(needle, at + needle.length)) {
      const { from, to } = originalSpan(folded, at, at + needle.length);
      if (!options.isWholeWord || isWholeWordAt(field.text, from, to)) {
        spans.push({ offset: from, length: to - from });
      }
    }
    return spans;
  };
}

/** Matches a regular expression one line at a time, so a match never crosses a line break. */
function regexFinder(pattern: RegExp): Finder {
  return (field) => {
    const spans: { offset: number; length: number }[] = [];
    let lineStart = 0;
    const scanLine = (lineEnd: number) => {
      const line = field.text.slice(lineStart, lineEnd);
      for (const match of line.matchAll(pattern)) {
        if (match[0].length > 0) {
          spans.push({ offset: lineStart + match.index, length: match[0].length });
        }
      }
    };
    for (const lineBreak of field.text.matchAll(LINE_BREAK)) {
      scanLine(lineBreak.index);
      lineStart = lineBreak.index + lineBreak[0].length;
    }
    scanLine(field.text.length);
    return spans;
  };
}

/** The pattern of the Regular expression toggle, or null when it isn't valid. */
export function createPattern(source: string, options: MatchOptions): RegExp | null {
  const wrapped = options.isWholeWord ? `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])` : source;
  try {
    return new RegExp(wrapped, options.isMatchCase ? "gu" : "giu");
  } catch {
    return null;
  }
}

/** Whether the span starts and ends at word boundaries, counting letters and digits of any script. */
function isWholeWordAt(text: string, from: number, to: number): boolean {
  const before = from > 0 ? characterBefore(text, from) : "";
  const after = to < text.length ? String.fromCodePoint(text.codePointAt(to)!) : "";
  return !WORD_CHARACTER.test(before) && !WORD_CHARACTER.test(after);
}

function characterBefore(text: string, index: number): string {
  const low = text.charCodeAt(index - 1);
  const isLowSurrogate = low >= 0xdc00 && low <= 0xdfff;
  return isLowSurrogate && index >= 2 ? text.slice(index - 2, index) : text.slice(index - 1, index);
}

/** Where `in:` reaches: a folder, or a directory inside one. */
interface Place {
  folderId: string;
  /** The directory's path in the folder, lowercase, or "" for the whole folder. */
  directory: string;
}

/**
 * What each `in:` value names: a workspace folder by name, a directory as `{folder}/{path}`, or a
 * directory path that only one folder has. Names and paths are matched without case.
 */
function resolveFolders(
  files: readonly IndexedFile[],
  filters: readonly QueryFilter[],
  folders: readonly SearchFolder[],
): Map<string, Place[]> {
  const places = new Map<string, Place[]>();
  for (const filter of filters) {
    if (filter.key !== "in") {
      continue;
    }
    for (const value of filter.values) {
      const lower = value.toLowerCase().replace(/^\/+|\/+$/gu, "");
      if (places.has(lower)) {
        continue;
      }
      const named = folders.filter((folder) => folder.name.toLowerCase() === lower);
      const slash = lower.indexOf("/");
      const nested =
        slash === -1
          ? []
          : folders
              .filter((folder) => folder.name.toLowerCase() === lower.slice(0, slash))
              .map((folder) => ({ folderId: folder.id, directory: lower.slice(slash + 1) }));
      const found = [...named.map((folder) => ({ folderId: folder.id, directory: "" })), ...nested];
      if (found.length === 0) {
        const holders = new Set(
          files.filter((file) => isInside(file.path.toLowerCase(), lower)).map((file) => file.folderId),
        );
        if (holders.size === 1) {
          found.push({ folderId: [...holders][0]!, directory: lower });
        }
      }
      places.set(lower, found);
    }
  }
  return places;
}

function isInside(path: string, directory: string): boolean {
  return directory === "" || path.startsWith(`${directory}/`);
}

/** Whether a file passes a filter on what it is, rather than on its text. Text filters pass here. */
function matchesFileFilter(file: IndexedFile, filter: QueryFilter, places: ReadonlyMap<string, Place[]>): boolean {
  let isMatch: boolean;
  switch (filter.key) {
    case "in": {
      const path = file.path.toLowerCase();
      isMatch = filter.values.some((value) =>
        (places.get(value.toLowerCase().replace(/^\/+|\/+$/gu, "")) ?? []).some(
          (place) => place.folderId === file.folderId && isInside(path, place.directory),
        ),
      );
      break;
    }
    case "type": {
      const extension = extensionOf(file.path);
      const kind = getFileKind(extension);
      isMatch = filter.values.some((value) => value === extension || (kind !== "unknown" && value === kind));
      break;
    }
    case "modified":
      isMatch = filter.ranges.some((range) => isInTime(file.modifiedAt, range));
      break;
    case "created":
      // Where the host can't tell when a file was created, as in the browser, `created:` matches nothing.
      if (file.createdAt === null) {
        return false;
      }
      isMatch = filter.ranges.some((range) => isInTime(file.createdAt!, range));
      break;
    case "size":
      isMatch = filter.ranges.some((range) => isInSize(file.size, range));
      break;
    default:
      return true;
  }
  return isMatch !== filter.isExcluded;
}

/** The file's extension, lowercase, or "" for a name without one, such as `README`. */
function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function isInTime(time: number, range: TimeRange): boolean {
  return (range.from === undefined || time >= range.from) && (range.to === undefined || time < range.to);
}

function isInSize(size: number, range: SizeRange): boolean {
  return (range.above === undefined || size > range.above) && (range.below === undefined || size < range.below);
}
