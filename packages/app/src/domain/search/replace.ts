import { createPattern, type FieldMatch } from "./match";

/** What Replace All puts in place of each match, and the search it replaces the matches of. */
export interface ReplaceSpec {
  /** The replace row's text. With a regular expression, `$1` and `$&` stand for a group and the whole match. */
  replacement: string;
  /** The Regular expression toggle's pattern, as the search ran it; null for words and phrases. */
  pattern: string | null;
  isMatchCase: boolean;
  isWholeWord: boolean;
}

/**
 * Says what a match becomes, given the line it is on, where it starts in the line, and its text.
 * The line is what a regular expression ran on, since the search matches one line at a time.
 */
export type Replacer = (line: string, index: number, matched: string) => string;

const LINE_BREAK = /\r\n|\r|\n/g;

/**
 * Builds what each match becomes, as the find bar's Replace does: words and phrases take the
 * replacement as typed; a regular expression's replacement reads `\n`, `\r`, `\t`, and `\\` as the
 * characters they name, and `$&`, `$1`, and `$$` as the whole match, a group, and a dollar sign.
 *
 * @param spec - The replacement and the search it applies to.
 * @returns The replacer.
 */
export function createReplacer(spec: ReplaceSpec): Replacer {
  if (spec.pattern === null) {
    return () => spec.replacement;
  }
  const global = createPattern(spec.pattern, spec);
  const template = unquote(spec.replacement);
  if (global === null) {
    return (_line, _index, matched) => expandReplacement(template, [matched]);
  }
  const sticky = new RegExp(global.source, global.flags.replace("g", "") + "y");
  return (line, index, matched) => {
    sticky.lastIndex = index;
    const found = sticky.exec(line);
    // A match a field filter found, rather than the pattern, has no groups.
    const groups = found !== null && found[0] === matched ? [...found] : [matched];
    return expandReplacement(template, groups);
  };
}

/**
 * Expands `$&`, `$1` to `$99`, and `$$` in a replacement, as CodeMirror's search does: `$12` reads as
 * group 12 when the pattern has it, and otherwise as group 1 followed by `2`.
 *
 * @param template - The replacement, its escapes already read.
 * @param groups - The whole match, then each group; a group that took no part is empty.
 * @returns The text the match becomes.
 */
export function expandReplacement(template: string, groups: readonly (string | undefined)[]): string {
  return template.replace(/\$([$&]|\d+)/g, (whole: string, name: string) => {
    if (name === "&") {
      return groups[0] ?? "";
    }
    if (name === "$") {
      return "$";
    }
    for (let length = name.length; length > 0; length -= 1) {
      const group = Number(name.slice(0, length));
      if (group > 0 && group < groups.length) {
        return (groups[group] ?? "") + name.slice(length);
      }
    }
    return whole;
  });
}

function unquote(text: string): string {
  return text.replace(/\\([nrt\\])/g, (_whole: string, character: string) =>
    character === "n" ? "\n" : character === "r" ? "\r" : character === "t" ? "\t" : "\\",
  );
}

/** Whether Replace All changes a match: one in the file's own text, at a line and column. */
export function isReplaceableMatch(match: FieldMatch): boolean {
  return match.isReplaceable && match.location?.kind === "text";
}

/**
 * Replaces the replaceable matches in a file's text. A match is found again at its line and column,
 * and left as it is when the text there differs from what the search found, or when it overlaps one
 * before it.
 *
 * @param text - The file's text, as the search read it.
 * @param matches - The matches to replace; those `isReplaceableMatch` refuses are left as they are.
 * @param replace - What each match becomes.
 * @returns The new text and how many matches it replaced.
 */
export function replaceInText(
  text: string,
  matches: readonly FieldMatch[],
  replace: Replacer,
): { text: string; count: number } {
  const lineStarts = [0];
  for (const lineBreak of text.matchAll(LINE_BREAK)) {
    lineStarts.push(lineBreak.index + lineBreak[0].length);
  }
  const lineEnd = (line: number) => {
    const next = lineStarts[line];
    if (next === undefined) {
      return text.length;
    }
    // The line ends before its break, which is `\r\n` or a single character.
    return text.startsWith("\r\n", next - 2) ? next - 2 : next - 1;
  };
  const spans = matches.flatMap((match) => {
    if (!isReplaceableMatch(match) || match.location?.kind !== "text") {
      return [];
    }
    const { line, column } = match.location;
    const start = lineStarts[line - 1];
    if (start === undefined) {
      return [];
    }
    const offset = start + column - 1;
    const matched = match.preview.text.slice(match.preview.from, match.preview.to);
    if (text.slice(offset, offset + match.length) !== matched) {
      return [];
    }
    const lineText = text.slice(start, lineEnd(line));
    return [{ offset, length: match.length, with: replace(lineText, offset - start, matched) }];
  });
  spans.sort((a, b) => a.offset - b.offset);
  let result = "";
  let at = 0;
  let count = 0;
  for (const span of spans) {
    if (span.offset < at) {
      continue;
    }
    result += text.slice(at, span.offset) + span.with;
    at = span.offset + span.length;
    count += 1;
  }
  return { text: result + text.slice(at), count };
}
