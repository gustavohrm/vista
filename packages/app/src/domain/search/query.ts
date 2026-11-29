/** A word or phrase to find; every one not excluded must appear in a file, in any field. */
export interface QueryTerm {
  text: string;
  isPhrase: boolean;
  /** `-draft`: files that contain it are left out. */
  isExcluded: boolean;
}

/** A span of time: from its start, inclusive, to its end, exclusive, in milliseconds since the epoch. */
export interface TimeRange {
  from?: number;
  to?: number;
}

/** A span of sizes in bytes: larger than `above`, smaller than `below`. */
export interface SizeRange {
  above?: number;
  below?: number;
}

/** A filter. A file matches when it matches any of the values, or none of them when excluded. */
export type QueryFilter = { isExcluded: boolean } & (
  | { key: "in"; values: string[] }
  | { key: "type"; values: string[] }
  /** The text only in the file's name or only in its path. */
  | { key: "name" | "path"; values: string[] }
  | { key: "modified" | "created"; ranges: TimeRange[] }
  | { key: "size"; ranges: SizeRange[] }
  /** A reader's field, such as `title:` or a front-matter key: the text only in fields of that name. */
  | { key: "field"; field: string; values: string[] }
);

/** A mistake in the query, which the view says in a hint below the field. */
export type QueryProblem =
  /** `colr:red`: searched as text. */
  | { kind: "unknown-key"; key: string }
  /** `modified:soon`: the filter is left out. */
  | { kind: "unreadable-value"; key: string }
  /** `type:meeting` when files have a `type` field: the fixed key wins, and `field.type:` reaches the field. */
  | { kind: "shadowed-field"; key: string };

export interface ParsedQuery {
  terms: QueryTerm[];
  /** With the Regular expression toggle, all the text that isn't a filter; otherwise null. */
  pattern: string | null;
  filters: QueryFilter[];
  problems: QueryProblem[];
}

export interface ParseQueryOptions {
  isRegex: boolean;
  /**
   * The names of the readers' fields the indexed files have, such as `title` or a front-matter key,
   * which are filter keys beside the fixed ones. A file's own `name` and `path` are not among them.
   */
  fieldNames: ReadonlySet<string>;
  /** The current time, for `today` and `<7d`. */
  now: Date;
}

/** The keys every workspace has. A fixed key wins over a reader's field of the same name. */
export const FIXED_KEYS = ["in", "type", "modified", "created", "size", "name", "path"] as const;

/** Reaches a reader's field whatever its name, as `field.type:` does when `type:` is the format filter. */
const FIELD_PREFIX = "field.";
const KEY = /^(-?)([\p{L}\p{N}_.-]+)(\\?):(.*)$/su;
const RELATIVE_TIME = /^([<>])(\d+)([dwy])$/;
const ABSOLUTE_TIME = /^([<>]?)(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const SIZE = /^([<>])(\d+(?:\.\d+)?)(b|kb|mb|gb)?$/;
const SIZE_UNITS: Readonly<Record<string, number>> = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 };
const DAYS_PER_UNIT: Readonly<Record<string, number>> = { d: 1, w: 7, y: 365 };
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** A part of the query between spaces, as typed. */
export interface QueryToken {
  /** The token as typed. */
  raw: string;
  start: number;
  end: number;
}

/**
 * Parses what the user typed into words, phrases, and filters, as `docs/specs/search.md`, "The query"
 * and "Filters", describes. It never throws: a mistake is reported as a problem and the rest of the
 * query still applies.
 *
 * @param text - The search field's text.
 * @param options - The Regular expression toggle, the indexed field names, and the current time.
 * @returns The query.
 */
export function parseQuery(text: string, { isRegex, fieldNames, now }: ParseQueryOptions): ParsedQuery {
  const query: ParsedQuery = { terms: [], pattern: null, filters: [], problems: [] };
  const textTokens: { raw: string; start: number; end: number }[] = [];
  for (const token of tokenizeQuery(text)) {
    const problemCount = query.problems.length;
    const filter = readFilterToken(token.raw, { fieldNames, now }, query.problems);
    if (filter) {
      query.filters.push(filter);
      continue;
    }
    if (query.problems.slice(problemCount).some((problem) => problem.kind === "unreadable-value")) {
      // A filter whose value can't be read is left out, not searched as text.
      continue;
    }
    // `in\:` writes a literal `in:`, which is not a filter.
    textTokens.push({ ...token, raw: token.raw.replace(/^(-?[\p{L}\p{N}_.-]+)\\:/u, "$1:") });
  }
  if (isRegex) {
    query.pattern = joinPattern(text, textTokens);
  } else {
    query.terms = textTokens.flatMap((token) => termOf(token.raw));
  }
  return query;
}

/**
 * Splits the text at spaces, keeping a quoted part, which may hold spaces, inside its token.
 *
 * @param text - The search field's text.
 * @returns Its tokens, in order.
 */
export function tokenizeQuery(text: string): QueryToken[] {
  const tokens: QueryToken[] = [];
  let index = 0;
  while (index < text.length) {
    if (/\s/u.test(text[index]!)) {
      index += 1;
      continue;
    }
    const start = index;
    let isQuoted = false;
    while (index < text.length && (isQuoted || !/\s/u.test(text[index]!))) {
      if (text[index] === '"') {
        isQuoted = !isQuoted;
      }
      index += 1;
    }
    tokens.push({ raw: text.slice(start, index), start, end: index });
  }
  return tokens;
}

/**
 * The text that isn't a filter, as typed, with its spaces at either end; where filters were taken
 * out, one space joins what is left.
 */
function joinPattern(text: string, tokens: readonly QueryToken[]): string | null {
  if (tokens.length === 0) {
    return null;
  }
  const before = text.slice(0, tokens[0]!.start);
  const after = text.slice(tokens.at(-1)!.end);
  let pattern = (/^\s*$/u.test(before) ? before : "") + tokens[0]!.raw;
  for (let index = 1; index < tokens.length; index += 1) {
    const previous = tokens[index - 1]!;
    const token = tokens[index]!;
    const between = text.slice(previous.end, token.start);
    pattern += (/^\s+$/u.test(between) ? between : " ") + token.raw;
  }
  return pattern + (/^\s*$/u.test(after) ? after : "");
}

function termOf(raw: string): QueryTerm[] {
  const isExcluded = raw.length > 1 && raw.startsWith("-");
  const body = isExcluded ? raw.slice(1) : raw;
  if (body.length >= 2 && body.startsWith('"') && body.endsWith('"')) {
    const phrase = body.slice(1, -1).trim();
    return phrase === "" ? [] : [{ text: phrase, isPhrase: true, isExcluded }];
  }
  const word = body.replaceAll('"', "");
  return word === "" ? [] : [{ text: word, isPhrase: false, isExcluded }];
}

/** A token written as a filter: `key:value`, or `-key:value` to exclude. */
export interface FilterToken {
  isExcluded: boolean;
  /** The key as typed. */
  key: string;
  /** The value as typed, commas and quotes included. */
  value: string;
}

/**
 * Reads a token as `key:value`, whether or not the key is a filter. `in\:` writes a literal `in:`,
 * which is not one.
 *
 * @param raw - The token as typed.
 * @returns Its key and value, or null for a token that isn't written as a filter.
 */
export function readFilterKey(raw: string): FilterToken | null {
  const match = KEY.exec(raw);
  if (!match || match[3] === "\\") {
    return null;
  }
  return { isExcluded: match[1] === "-", key: match[2]!, value: match[4]! };
}

/** Reads a `key:value` token as a filter, or returns null for text, recording any mistake. */
function readFilterToken(
  raw: string,
  context: { fieldNames: ReadonlySet<string>; now: Date },
  problems: QueryProblem[],
): QueryFilter | null {
  const token = readFilterKey(raw);
  if (!token) {
    return null;
  }
  const { isExcluded } = token;
  const key = token.key.toLowerCase();
  const values = splitFilterValues(token.value);
  if (key.startsWith(FIELD_PREFIX) && key.length > FIELD_PREFIX.length) {
    const typed = token.key.slice(FIELD_PREFIX.length);
    const field = findField(context.fieldNames, typed.toLowerCase()) ?? typed;
    return fieldFilter(field, values, isExcluded, problems);
  }
  if ((FIXED_KEYS as readonly string[]).includes(key) && findField(context.fieldNames, key) !== undefined) {
    problems.push({ kind: "shadowed-field", key });
  }
  switch (key) {
    case "in":
    case "type":
    case "name":
    case "path":
      if (values.length === 0) {
        problems.push({ kind: "unreadable-value", key });
        return null;
      }
      return { key, values: key === "type" ? values.map(normalizeType) : values, isExcluded };
    case "modified":
    case "created":
      return rangeFilter(
        key,
        values.map((value) => readTime(value, context.now)),
        isExcluded,
        problems,
      );
    case "size":
      return rangeFilter(key, values.map(readSize), isExcluded, problems);
    default: {
      const field = findField(context.fieldNames, key);
      if (field === undefined) {
        problems.push({ kind: "unknown-key", key: token.key });
        return null;
      }
      return fieldFilter(field, values, isExcluded, problems);
    }
  }
}

/** A `modified:`, `created:`, or `size:` filter, or null with a problem when any value can't be read. */
function rangeFilter(
  key: "modified" | "created" | "size",
  ranges: readonly (TimeRange | SizeRange | null)[],
  isExcluded: boolean,
  problems: QueryProblem[],
): QueryFilter | null {
  if (ranges.length === 0 || ranges.includes(null)) {
    problems.push({ kind: "unreadable-value", key });
    return null;
  }
  return { key, ranges, isExcluded } as QueryFilter;
}

/** The field a lowercase key names, matched without case, as keys are. */
function findField(fieldNames: ReadonlySet<string>, key: string): string | undefined {
  return [...fieldNames].find((name) => name.toLowerCase() === key);
}

function fieldFilter(
  field: string,
  values: string[],
  isExcluded: boolean,
  problems: QueryProblem[],
): QueryFilter | null {
  if (values.length === 0) {
    problems.push({ kind: "unreadable-value", key: field });
    return null;
  }
  return { key: "field", field, values, isExcluded };
}

/**
 * Splits a filter's value at commas outside quotes, without the quotes, leaving out empty values.
 *
 * @param value - The value as typed, as in `work,"my notes"`.
 * @returns The values, as in `work` and `my notes`.
 */
export function splitFilterValues(value: string): string[] {
  const values: string[] = [];
  let current = "";
  let isQuoted = false;
  for (const character of value) {
    if (character === '"') {
      isQuoted = !isQuoted;
    } else if (character === "," && !isQuoted) {
      values.push(current);
      current = "";
    } else {
      current += character;
    }
  }
  values.push(current);
  return values.map((item) => item.trim()).filter((item) => item !== "");
}

/**
 * `type:.MD` is `type:md`: an extension or a kind name, lowercase, without a dot.
 *
 * @param value - A `type:` value as typed.
 * @returns The value as the filter compares it.
 */
export function normalizeType(value: string): string {
  return value.toLowerCase().replace(/^\./, "");
}

/**
 * Reads `today`, `<7d` (within the last 7 days), `>7d` (more than 7 days ago), `2026`, `2026-03`,
 * `2026-03-15` (within that year, month, or day), and `<` or `>` before a date (before it begins,
 * after it ends). Dates are in local time, as the user reads them.
 */
function readTime(value: string, now: Date): TimeRange | null {
  const lower = value.toLowerCase();
  if (lower === "today") {
    return { from: startOfDay(now).getTime() };
  }
  const relative = RELATIVE_TIME.exec(lower);
  if (relative) {
    const days = Number(relative[2]) * DAYS_PER_UNIT[relative[3]!]!;
    const edge = now.getTime() - days * MS_PER_DAY;
    return relative[1] === "<" ? { from: edge } : { to: edge };
  }
  const absolute = ABSOLUTE_TIME.exec(lower);
  if (!absolute) {
    return null;
  }
  const [, operator, yearText, monthText, dayText] = absolute;
  const year = Number(yearText);
  const month = monthText === undefined ? undefined : Number(monthText) - 1;
  const day = dayText === undefined ? undefined : Number(dayText);
  const start = new Date(year, month ?? 0, day ?? 1);
  if (start.getFullYear() !== year || start.getMonth() !== (month ?? 0) || start.getDate() !== (day ?? 1)) {
    // `2026-02-30` or `2026-13` rolls over into another date; it is a typing mistake, not that date.
    return null;
  }
  const end =
    day !== undefined
      ? new Date(year, month!, day + 1)
      : month !== undefined
        ? new Date(year, month + 1, 1)
        : new Date(year + 1, 0, 1);
  if (operator === "<") {
    return { to: start.getTime() };
  }
  if (operator === ">") {
    return { from: end.getTime() };
  }
  return { from: start.getTime(), to: end.getTime() };
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Reads `>1mb` or `<10kb`, in units of 1,024 as **Largest file to open (MB)** counts them; a bare number is bytes. */
function readSize(value: string): SizeRange | null {
  const size = SIZE.exec(value.toLowerCase());
  if (!size) {
    return null;
  }
  const bytes = Number(size[2]) * SIZE_UNITS[size[3] ?? "b"]!;
  return size[1] === ">" ? { above: bytes } : { below: bytes };
}
