/**
 * Where a field's text, or a match in it, lies in its file. Only `text` exists in the first stage of
 * search; the other kinds are here so a later format, such as PDF or video, adds no case to code that
 * already handles locations.
 */
export type SearchLocation =
  | { kind: "text"; line: number; column: number }
  | { kind: "page"; page: number }
  | { kind: "time"; seconds: number }
  | { kind: "key"; path: readonly string[] };

export type TextLocation = Extract<SearchLocation, { kind: "text" }>;

/** One piece of what a reader found in a file, such as its content, a heading, or a tag. */
export interface SearchField {
  /** `name`, `path`, `content`, `title`, `heading`, `tag`, `header`, or a format's own, such as a front-matter key. */
  name: string;
  text: string;
  /** Where the text begins in the file; null for `name` and `path`, which are not in the file. */
  start: SearchLocation | null;
  /** Whether the text is the file's own text from its start, as written, so replace can change it in place. */
  isReplaceable: boolean;
}

/** A line and column, both from 1, the column counted in UTF-16 code units as the editor counts it. */
export const FILE_START: TextLocation = { kind: "text", line: 1, column: 1 };

const LINE_BREAK = /\r\n|\r|\n/g;

/**
 * Maps offsets in a text to lines and columns. `\r\n`, `\r`, and `\n` each end one line, as in the
 * editor. Building it scans the text once, so a reader locating every heading of a long note does
 * not scan it again for each one.
 *
 * @param text - The text the offsets point into.
 * @returns A function from an offset to its line and column, both from 1.
 */
export function createTextLocator(text: string): (offset: number) => TextLocation {
  const lineStarts = [0];
  for (const lineBreak of text.matchAll(LINE_BREAK)) {
    lineStarts.push(lineBreak.index + lineBreak[0].length);
  }
  return (offset) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (lineStarts[middle]! <= offset) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return { kind: "text", line: low + 1, column: offset - lineStarts[low]! + 1 };
  };
}

/**
 * Where a match lies in its file: its field's start moved by the match's offset in the field's text.
 * Each line break before the match adds a line and starts the column again at 1; otherwise the offset
 * adds to the column. A start of any other kind is the match's location as it is.
 *
 * @param start - The field's start.
 * @param text - The field's text.
 * @param offset - The match's offset in the field's text.
 * @returns The match's location in the file.
 */
export function locateMatch(start: SearchLocation, text: string, offset: number): SearchLocation {
  if (start.kind !== "text") {
    return start;
  }
  const { line, column } = createTextLocator(text)(offset);
  return line === 1
    ? { kind: "text", line: start.line, column: start.column + column - 1 }
    : { kind: "text", line: start.line + line - 1, column };
}

/**
 * The fields every file has: its name and its path in its folder. Neither is in the file, so neither
 * has a start or can be replaced.
 *
 * @param path - The file's path in its folder, with `/` separators.
 * @returns The `name` and `path` fields.
 */
export function fileFields(path: string): SearchField[] {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return [
    { name: "name", text: name, start: null, isReplaceable: false },
    { name: "path", text: path, start: null, isReplaceable: false },
  ];
}

/**
 * The whole text as the `content` field.
 *
 * @param text - The file's text.
 * @returns The `content` field, starting at the file's start.
 */
export function contentField(text: string): SearchField {
  return { name: "content", text, start: FILE_START, isReplaceable: true };
}
