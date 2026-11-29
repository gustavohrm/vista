import {
  filterFiles,
  isFileFilter,
  MAX_RESULT_MATCHES,
  searchFiles,
  type FileResult,
  type MatchOptions,
  type SearchFolder,
  type SearchOutcome,
} from "./match";
import { parseQuery, type ParsedQuery, type QueryProblem } from "./query";
import type { IndexedFile, SearchIndex } from "./search-index";

/** How many files the regular-expression worker searches between reporting what it found. */
const REGEX_PART_FILES = 25;

/** A search the window asks of the index's worker. */
export interface SearchRequest extends MatchOptions {
  /** The search field's text. */
  text: string;
  isRegex: boolean;
  folders: SearchFolder[];
  /** The current time, for `today` and `<7d`, in milliseconds since the epoch. */
  now: number;
}

/** What a regular expression searches, which the index's worker hands to the regular-expression worker. */
export interface RegexJob {
  /** The files that passed the filters on what a file is, which the index's worker applied. */
  files: IndexedFile[];
  /** The query with only its pattern and text filters left. */
  query: ParsedQuery;
  options: MatchOptions;
}

/** What the regular-expression worker found in one part of its files. */
export interface RegexPart {
  files: FileResult[];
  matchCount: number;
  isTruncated: boolean;
  /** Whether this is the last part. */
  isDone: boolean;
}

/**
 * Parses a search and runs it on the index. Words and phrases are searched here, in the index's
 * worker; a regular expression, which can run for minutes, comes back as a job for the
 * regular-expression worker, which can be ended without losing the index.
 *
 * @returns The query's problems, and the outcome or the regular expression's job.
 */
export function startSearch(
  index: SearchIndex,
  request: SearchRequest,
): { problems: QueryProblem[]; outcome: SearchOutcome } | { problems: QueryProblem[]; job: RegexJob } {
  const query = parseQuery(request.text, {
    isRegex: request.isRegex,
    fieldNames: index.fieldNames(),
    now: new Date(request.now),
  });
  const options = { isMatchCase: request.isMatchCase, isWholeWord: request.isWholeWord };
  const context = { ...options, folders: request.folders };
  if (query.pattern === null) {
    return { problems: query.problems, outcome: searchFiles(index.files(), query, context) };
  }
  // An invalid pattern is said at once; searching no files only compiles it.
  const checked = searchFiles([], query, context);
  if (checked.kind === "invalid-regex") {
    return { problems: query.problems, outcome: checked };
  }
  return {
    problems: query.problems,
    job: {
      files: filterFiles(index.files(), query.filters, request.folders),
      query: { ...query, filters: query.filters.filter((filter) => !isFileFilter(filter)) },
      options,
    },
  };
}

/**
 * Runs a regular expression's job a few files at a time, reporting each part, so a job ended at
 * 3 seconds still shows what it found.
 *
 * @param job - The job the index's worker handed over.
 * @param report - Receives each part; the last says it is done.
 */
export function runRegexJob(job: RegexJob, report: (part: RegexPart) => void): void {
  let matchCount = 0;
  for (let start = 0; start < job.files.length; start += REGEX_PART_FILES) {
    const outcome = searchFiles(job.files.slice(start, start + REGEX_PART_FILES), job.query, {
      ...job.options,
      folders: [],
      maxMatches: MAX_RESULT_MATCHES - matchCount,
    });
    if (outcome.kind !== "results") {
      break;
    }
    matchCount += outcome.matchCount;
    const isDone = outcome.isTruncated || start + REGEX_PART_FILES >= job.files.length;
    report({ files: outcome.files, matchCount: outcome.matchCount, isTruncated: outcome.isTruncated, isDone });
    if (isDone) {
      return;
    }
  }
  report({ files: [], matchCount: 0, isTruncated: false, isDone: true });
}
