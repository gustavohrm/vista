/** A piece of a note's text and the offset of its first character in the note. */
export interface Span {
  text: string;
  offset: number;
}

/** A line of a note, without its line break. */
export interface Line {
  text: string;
  offset: number;
}

/** A front-matter key and its values: one for a scalar, one per item for a list, none when empty. */
export interface FrontMatterEntry {
  key: string;
  values: Span[];
}

const FRONT_MATTER_OPEN = /^---[ \t]*$/;
const FRONT_MATTER_CLOSE = /^(---|\.\.\.)[ \t]*$/;
const BLANK_LINE = /^[ \t]*$/;

/** A note's text split into its lines, each with its offset; a trailing line break leaves an empty last line. */
export function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let offset = 0;
  for (const lineBreak of text.matchAll(/\r\n|\r|\n/g)) {
    lines.push({ text: text.slice(offset, lineBreak.index), offset });
    offset = lineBreak.index + lineBreak[0].length;
  }
  lines.push({ text: text.slice(offset), offset });
  return lines;
}

/**
 * The index of the first line after the front matter: a block that opens with `---` on the first line
 * and closes with `---` or `...`. A block that never closes is no front matter, and the note starts
 * at its first line.
 */
export function frontMatterEnd(lines: readonly Line[]): number {
  if (!FRONT_MATTER_OPEN.test(lines[0]?.text ?? "")) {
    return 0;
  }
  const close = lines.findIndex((line, index) => index > 0 && FRONT_MATTER_CLOSE.test(line.text));
  return close === -1 ? 0 : close + 1;
}

/** A note's front matter, apart from the rest of its text. */
export interface SplitNote {
  /** The front matter as written: its opening and closing lines, and the blank lines after it. */
  block: string;
  /** The lines between the opening and closing lines, as written. */
  source: string;
  /** Its entries, or null when it isn't flat, as `parseFrontMatter` reads it. */
  entries: FrontMatterEntry[] | null;
  /** The text after the block. */
  body: string;
}

/**
 * Splits a note's front matter from its text, so the text can be edited apart from it and the two
 * joined again, `block + body`, with the front matter unchanged.
 *
 * @param text - The note's text.
 * @returns The parts, or null when the note has no front matter.
 */
export function splitFrontMatter(text: string): SplitNote | null {
  const lines = splitLines(text);
  const end = frontMatterEnd(lines);
  if (end === 0) {
    return null;
  }
  let bodyStart = end;
  // The blank lines after it stay with it, so a rewritten text keeps the space that set the two apart.
  while (bodyStart < lines.length - 1 && BLANK_LINE.test(lines[bodyStart]!.text)) {
    bodyStart += 1;
  }
  const bodyOffset = bodyStart < lines.length ? lines[bodyStart]!.offset : text.length;
  const inner = lines.slice(1, end - 1);
  const closing = lines[end - 1]!;
  return {
    block: text.slice(0, bodyOffset),
    source: text.slice(lines[1]!.offset, closing.offset).replace(/\r?\n$|\r$/, ""),
    entries: parseFrontMatter(inner),
    body: text.slice(bodyOffset),
  };
}

/**
 * Joins a note's front matter and its text, as `splitFrontMatter` parted them. Without front matter, a divider
 * the text starts with is written with stars when its dashes would read as front matter, as when the text above
 * it is deleted and another divider follows.
 *
 * @param block - The front matter as written, or an empty string.
 * @param body - The text after it.
 * @returns The note's text, which splits into the same two parts.
 */
export function joinFrontMatter(block: string, body: string): string {
  return block === "" && splitFrontMatter(body) ? body.replace(/^---/, "***") : block + body;
}

const KEY_LINE = /^([^\s:#'"[{-][^:]*?):(?:[ \t]+(.*?))?[ \t]*$/;
const LIST_ITEM = /^([ \t]*)-(?:[ \t]+(.*?))?[ \t]*$/;
const SKIPPED_LINE = /^[ \t]*(?:#.*)?$/;
const COMMENT = /[ \t]+#.*$/;
/** Characters that start YAML this parser doesn't read: block text, maps, anchors, aliases, and tags. */
const UNSUPPORTED_START = /^[|>{&*!%@`]/;

/**
 * Reads flat front matter: `key: value`, with a plain, `'single'`, or `"double"` quoted value, a
 * `[a, b]` list, or a `- item` list on the lines below. Anything else, such as a nested map, block
 * text, or a quoted value with an escape, whose text would differ from the note's, is not read: the
 * whole front matter then counts as not parsing, and the note is searched as content only.
 *
 * @param lines - The lines between the front matter's opening and closing lines.
 * @returns The entries in order, or null when the front matter isn't flat.
 */
export function parseFrontMatter(lines: readonly Line[]): FrontMatterEntry[] | null {
  const entries: FrontMatterEntry[] = [];
  const keys = new Set<string>();
  let list: FrontMatterEntry | null = null;
  for (const line of lines) {
    if (SKIPPED_LINE.test(line.text)) {
      continue;
    }
    const item = LIST_ITEM.exec(line.text);
    if (item) {
      if (list === null) {
        return null;
      }
      const value =
        item[2] === undefined ? [] : readScalar(item[2], line.offset + line.text.indexOf(item[2], item[1]!.length + 1));
      if (value === null) {
        return null;
      }
      list.values.push(...value);
      continue;
    }
    const keyLine = KEY_LINE.exec(line.text);
    if (!keyLine || keys.has(keyLine[1]!)) {
      return null;
    }
    const key = keyLine[1]!;
    keys.add(key);
    const raw = keyLine[2];
    const values = raw === undefined ? [] : readValue(raw, line.offset + line.text.indexOf(raw, key.length + 1));
    if (values === null) {
      return null;
    }
    const entry = { key, values };
    entries.push(entry);
    list = raw === undefined ? entry : null;
  }
  return entries;
}

function readValue(raw: string, offset: number): Span[] | null {
  return raw.startsWith("[") ? readFlowList(raw, offset) : readScalar(raw, offset);
}

/** A scalar's text without its quotes, or none for an empty one; null for one this parser doesn't read. */
function readScalar(raw: string, offset: number): Span[] | null {
  const quote = raw[0];
  if (quote === '"' || quote === "'") {
    const close = raw.indexOf(quote, 1);
    const text = raw.slice(1, close);
    const rest = raw.slice(close + 1);
    if (close === -1 || text.includes("\\") || !SKIPPED_LINE.test(rest)) {
      return null;
    }
    return text === "" ? [] : [{ text, offset: offset + 1 }];
  }
  if (UNSUPPORTED_START.test(raw) || raw.startsWith("[")) {
    return null;
  }
  const text = raw.replace(COMMENT, "");
  return text === "" ? [] : [{ text, offset }];
}

/** A `[a, "b"]` list's items, each without its quotes; null for one this parser doesn't read. */
function readFlowList(raw: string, offset: number): Span[] | null {
  const withoutComment = raw.replace(COMMENT, "");
  if (!withoutComment.endsWith("]")) {
    return null;
  }
  const values: Span[] = [];
  let index = 1;
  const end = withoutComment.length - 1;
  while (index < end) {
    const itemEnd = itemEndIn(withoutComment, index, end);
    const item = withoutComment.slice(index, itemEnd);
    const leading = item.length - item.trimStart().length;
    const trimmed = item.trim();
    if (trimmed !== "") {
      const value = readScalar(trimmed, offset + index + leading);
      // A bracket or brace in an unquoted item is a nested list or map.
      if (value === null || (!/^["']/.test(trimmed) && /[[\]{}]/.test(trimmed))) {
        return null;
      }
      values.push(...value);
    }
    index = itemEnd + 1;
  }
  return values;
}

/** The offset of the comma or closing bracket that ends a list item, past any quoted text. */
function itemEndIn(text: string, start: number, end: number): number {
  const quote = text.slice(start).trimStart()[0];
  let index = start;
  if (quote === '"' || quote === "'") {
    const open = text.indexOf(quote, start);
    const close = text.indexOf(quote, open + 1);
    index = close === -1 ? end : close + 1;
  }
  const comma = text.indexOf(",", index);
  return comma === -1 || comma > end ? end : comma;
}
