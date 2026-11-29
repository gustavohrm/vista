import { createTextLocator, type SearchField, type TextLocation } from "./fields";
import { type FrontMatterEntry, type Line, parseFrontMatter, type Span } from "./front-matter";
import { readTextFile, type SearchReader } from "./readers";

/**
 * A Markdown note: its name, path, and content; `heading`, each heading; `title`, the front matter's
 * `title` or else the first heading; `tag`, the front matter's `tags` and each `#tag`; and each other
 * front-matter key by its own name, except `name`, `path`, and `content`. Each is the note's own text from its start, so each is replaceable.
 */
export const readMarkdown: SearchReader = (file) => readTextFile(file, markdownFields);

/** The front-matter key whose values are `tag` fields, as `#tag`s in the text are. */
const TAGS_KEY = "tags";
const TITLE_KEY = "title";
/** The fields every file has, which a front-matter key of the same name would blur, so it is not read. */
const FILE_FIELDS = new Set(["name", "path", "content"]);

const FRONT_MATTER_OPEN = /^---[ \t]*$/;
const FRONT_MATTER_CLOSE = /^(---|\.\.\.)[ \t]*$/;
const ATX_HEADING = /^( {0,3})(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const SETEXT_UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const INDENTED_CODE = /^(?: {4}|\t)/;
const BLANK = /^[ \t]*$/;
/** A thematic break, list item, block quote, or HTML block, none of which a setext underline makes a heading. */
const NOT_PARAGRAPH = /^ {0,3}(?:(?:[-*_][ \t]*){3,}$|[-*+](?:[ \t]|$)|\d{1,9}[.)](?:[ \t]|$)|>|<)/;
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const CODE_SPAN = /(`+)[^`]*?\1/g;
/**
 * A tag: `#` after the line's start or a space, then letters, marks, digits, `_`, `-`, and `/`, with at
 * least one that isn't a digit, so `#1` in "issue #1" is not a tag.
 */
const TAG = /(?<=^|\s)#([\p{L}\p{M}\p{N}_/-]*[\p{L}\p{M}_/-][\p{L}\p{M}\p{N}_/-]*)/gu;

function markdownFields(text: string): SearchField[] {
  const lines = splitLines(text);
  const bodyStart = frontMatterEnd(lines);
  const body = lines.slice(bodyStart);
  // A front matter that doesn't parse leaves the note searched as content only.
  const entries = bodyStart === 0 ? [] : (parseFrontMatter(lines.slice(1, bodyStart - 1)) ?? []);
  const locate = createTextLocator(text);
  const toField = (name: string) => (span: Span) => ({
    name,
    text: span.text,
    start: locate(span.offset) satisfies TextLocation,
    isReplaceable: true,
  });
  const headings = readHeadings(text, body);
  const titles = valuesOf(entries, TITLE_KEY);
  return [
    ...(titles.length > 0 ? titles : headings.slice(0, 1)).map(toField("title")),
    ...headings.map(toField("heading")),
    ...valuesOf(entries, TAGS_KEY).map(withoutHash).map(toField("tag")),
    ...readTags(body).map(toField("tag")),
    ...entries
      .filter((entry) => entry.key !== TITLE_KEY && entry.key !== TAGS_KEY && !FILE_FIELDS.has(entry.key.toLowerCase()))
      .flatMap((entry) => entry.values.map(toField(entry.key))),
  ];
}

function valuesOf(entries: readonly FrontMatterEntry[], key: string): Span[] {
  return entries.find((entry) => entry.key === key)?.values ?? [];
}

/** A front-matter tag written `#work` is the tag `work`, as in the text. */
function withoutHash(span: Span): Span {
  return span.text.startsWith("#") ? { text: span.text.slice(1), offset: span.offset + 1 } : span;
}

function splitLines(text: string): Line[] {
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
function frontMatterEnd(lines: readonly Line[]): number {
  if (!FRONT_MATTER_OPEN.test(lines[0]?.text ?? "")) {
    return 0;
  }
  const close = lines.findIndex((line, index) => index > 0 && FRONT_MATTER_CLOSE.test(line.text));
  return close === -1 ? 0 : close + 1;
}

/**
 * The note's headings in order: ATX headings, `# Title`, and setext ones, a paragraph underlined with
 * `=` or `-`. Lines in fenced and indented code are skipped, so a `#` comment in a code block is not a
 * heading. A heading inside a block quote or a list item is not read.
 */
function readHeadings(text: string, lines: readonly Line[]): Span[] {
  const headings: Span[] = [];
  let paragraph: Line[] = [];
  let fence: string | null = null;
  for (const line of lines) {
    if (fence !== null) {
      if (closesFence(line.text, fence)) {
        fence = null;
      }
      continue;
    }
    const opening = FENCE.exec(line.text);
    if (opening) {
      fence = opening[1]!;
      paragraph = [];
      continue;
    }
    if (paragraph.length > 0 && SETEXT_UNDERLINE.test(line.text)) {
      headings.push(setextHeading(text, paragraph));
      paragraph = [];
      continue;
    }
    const atx = ATX_HEADING.exec(line.text);
    if (atx) {
      const content = atx[3];
      if (content) {
        const contentStart = line.text.indexOf(content, atx[1]!.length + atx[2]!.length);
        headings.push({ text: content, offset: line.offset + contentStart });
      }
      paragraph = [];
    } else if (
      BLANK.test(line.text) ||
      NOT_PARAGRAPH.test(line.text) ||
      (paragraph.length === 0 && INDENTED_CODE.test(line.text))
    ) {
      paragraph = [];
    } else {
      paragraph.push(line);
    }
  }
  return headings;
}

function closesFence(text: string, fence: string): boolean {
  const closing = FENCE.exec(text);
  return (
    closing !== null &&
    closing[1]![0] === fence[0] &&
    closing[1]!.length >= fence.length &&
    BLANK.test(text.slice(closing[0].length))
  );
}

/** A setext heading's text: its paragraph's lines as written, from its first character to its last. */
function setextHeading(text: string, paragraph: readonly Line[]): Span {
  const first = paragraph[0]!;
  const last = paragraph.at(-1)!;
  const offset = first.offset + first.text.length - first.text.trimStart().length;
  return { text: text.slice(offset, last.offset + last.text.trimEnd().length), offset };
}

/**
 * Each `#tag` outside code, by its name without the `#`, starting after it. An indented line is code
 * only where a code block can start: after a blank line, the note's start, or more code, and outside a
 * list, so a tag in a nested list item or a paragraph's indented continuation is read.
 */
function readTags(lines: readonly Line[]): Span[] {
  const tags: Span[] = [];
  let fence: string | null = null;
  let canStartCode = true;
  let isInList = false;
  for (const line of lines) {
    if (fence !== null) {
      if (closesFence(line.text, fence)) {
        fence = null;
      }
      continue;
    }
    const opening = FENCE.exec(line.text);
    if (opening) {
      fence = opening[1]!;
      canStartCode = false;
      continue;
    }
    if (BLANK.test(line.text)) {
      canStartCode = true;
      continue;
    }
    if (INDENTED_CODE.test(line.text)) {
      if (canStartCode && !isInList) {
        continue;
      }
    } else {
      isInList = LIST_ITEM.test(line.text);
    }
    canStartCode = false;
    const withoutCode = line.text.replace(CODE_SPAN, (span) => " ".repeat(span.length));
    for (const tag of withoutCode.matchAll(TAG)) {
      tags.push({ text: tag[1]!, offset: line.offset + tag.index + 1 });
    }
  }
  return tags;
}
