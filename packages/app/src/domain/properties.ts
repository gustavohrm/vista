import { frontMatterEnd, splitFrontMatter, splitLines, type Line } from "./search/front-matter";

/** A front-matter field as the Properties table shows it. */
export interface Property {
  key: string;
  /** The value as written after `key:`, or its lines below the key, joined with `\n`. */
  value: string;
  /** Whether the value is written on the lines below the key, such as a list of `- item` lines. */
  isMultiline: boolean;
}

/** Why a key can't name a property. */
export type PropertyKeyProblem = "empty" | "colon" | "taken";

/** A field and where it sits in the note's lines. */
interface Field extends Property {
  /** The index of the key's line. */
  start: number;
  /** The index of the line after the field's last line. */
  end: number;
  /** The key's line up to its value: the key, the colon, and the spaces after it. */
  prefix: string;
}

/** A note's flat front matter, read into fields. */
interface Block {
  lines: Line[];
  /** The index of the closing line. */
  close: number;
  fields: Field[];
}

const SKIPPED_LINE = /^[ \t]*(?:#.*)?$/;
/** A line that is neither blank, a comment, nor a list item: in flat front matter, a key's line. */
const KEY_LINE = /^[^\s#-]/;

function readBlock(text: string): Block | null {
  const split = splitFrontMatter(text);
  if (!split?.entries) {
    return null;
  }
  const lines = splitLines(text);
  const close = frontMatterEnd(lines) - 1;
  const fields: Field[] = [];
  for (let index = 1; index < close; index += 1) {
    const line = lines[index]!.text;
    if (!KEY_LINE.test(line)) {
      continue;
    }
    // `parseFrontMatter` read this block as flat, so its keys come in the order of these lines.
    const { key } = split.entries[fields.length]!;
    const rest = line.slice(key.length + 1);
    const inline = rest.trim();
    let end = index + 1;
    if (inline === "") {
      // The value's lines run to the last item before the next key; comments after it belong to no field.
      for (let next = index + 1; next < close && !KEY_LINE.test(lines[next]!.text); next += 1) {
        if (!SKIPPED_LINE.test(lines[next]!.text)) {
          end = next + 1;
        }
      }
    }
    const isMultiline = end > index + 1;
    fields.push({
      key,
      value: isMultiline
        ? lines
            .slice(index + 1, end)
            .map((item) => item.text)
            .join("\n")
        : inline,
      isMultiline,
      start: index,
      end,
      prefix: line.slice(0, line.length - rest.trimStart().length),
    });
  }
  return { lines, close, fields };
}

/** The line break the block uses: the one after its opening line. */
function lineBreakOf(text: string, lines: readonly Line[]): string {
  return text.slice(lines[0]!.text.length, lines[1]!.offset);
}

/** The note with lines `start` to `end` replaced by `replacement`, each line followed by the block's line break. */
function replaceLines(text: string, block: Block, start: number, end: number, replacement: string[]): string {
  const lineBreak = lineBreakOf(text, block.lines);
  const written = replacement.map((line) => line + lineBreak).join("");
  return text.slice(0, block.lines[start]!.offset) + written + text.slice(block.lines[end]!.offset);
}

/**
 * The fields of a note's front matter, each value as written.
 *
 * @param text - The note's text.
 * @returns The fields in order, or null when the note has no front matter or it isn't flat.
 */
export function readProperties(text: string): Property[] | null {
  return readBlock(text)?.fields.map(({ key, value, isMultiline }) => ({ key, value, isMultiline })) ?? null;
}

/**
 * Sets a field's value as typed, rewriting only the field's lines. A field written on the lines
 * below its key stays there, and a value with a line break is written there too.
 *
 * @param text - The note's text.
 * @param key - The field's key.
 * @param value - The value, as written after `key:` or, with line breaks, as the lines below it.
 * @returns The note's text, unchanged when it has no such field.
 */
export function setPropertyValue(text: string, key: string, value: string): string {
  const block = readBlock(text);
  const field = block?.fields.find((candidate) => candidate.key === key);
  if (!block || !field) {
    return text;
  }
  const typed = value.replace(/\s+$/, "");
  const keyOnly = field.prefix.trimEnd();
  let replacement: string[];
  if (typed === "") {
    replacement = [keyOnly];
  } else if (field.isMultiline || typed.includes("\n")) {
    replacement = [keyOnly, ...typed.split(/\r\n|\r|\n/)];
  } else {
    // An empty field has no space after its colon to keep.
    replacement = [(field.prefix === keyOnly ? `${keyOnly} ` : field.prefix) + typed.trimStart()];
  }
  return replaceLines(text, block, field.start, field.end, replacement);
}

/**
 * Renames a field, rewriting only its key's line.
 *
 * @param text - The note's text.
 * @param key - The field's key.
 * @param newKey - The new key, trimmed here; check it with `propertyKeyProblem` first.
 * @returns The note's text, unchanged when it has no such field.
 */
export function renameProperty(text: string, key: string, newKey: string): string {
  const block = readBlock(text);
  const field = block?.fields.find((candidate) => candidate.key === key);
  if (!block || !field) {
    return text;
  }
  const line = block.lines[field.start]!.text;
  return replaceLines(text, block, field.start, field.start + 1, [newKey.trim() + line.slice(key.length)]);
}

/**
 * Adds an empty field at the end of the front matter.
 *
 * @param text - The note's text.
 * @param key - The key, trimmed here; check it with `propertyKeyProblem` first.
 * @returns The note's text, unchanged when its front matter isn't flat.
 */
export function addProperty(text: string, key: string): string {
  const block = readBlock(text);
  if (!block) {
    return text;
  }
  return replaceLines(text, block, block.close, block.close, [`${key.trim()}:`]);
}

/**
 * Removes a field's lines. Removing the last field removes the whole front matter, with the blank
 * lines after it.
 *
 * @param text - The note's text.
 * @param key - The field's key.
 * @returns The note's text, unchanged when it has no such field.
 */
export function removeProperty(text: string, key: string): string {
  const block = readBlock(text);
  const field = block?.fields.find((candidate) => candidate.key === key);
  if (!block || !field) {
    return text;
  }
  if (block.fields.length === 1) {
    return splitFrontMatter(text)!.body;
  }
  return replaceLines(text, block, field.start, field.end, []);
}

/**
 * Checks a key for a new or renamed field: trimmed, it must not be empty, hold a colon, or be
 * another field's key already.
 *
 * @param text - The note's text.
 * @param key - The key as typed.
 * @param currentKey - The key of the field being renamed, which the new key may keep.
 * @returns What is wrong with it, or null when it can be used.
 */
export function propertyKeyProblem(text: string, key: string, currentKey?: string): PropertyKeyProblem | null {
  const trimmed = key.trim();
  if (trimmed === "") {
    return "empty";
  }
  if (trimmed.includes(":")) {
    return "colon";
  }
  const isTaken = readProperties(text)?.some((field) => field.key === trimmed && field.key !== currentKey) ?? false;
  return isTaken ? "taken" : null;
}
