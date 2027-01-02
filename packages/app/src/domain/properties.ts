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
  return (
    readBlock(text)?.fields.map(({ key, value, isMultiline }) => ({
      key,
      value,
      isMultiline,
    })) ?? null
  );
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

/** How the Properties table shows a value, read from the value as written; nothing about it is stored. */
export type PropertyType =
  | { kind: "boolean"; value: boolean }
  | { kind: "date"; value: string }
  | { kind: "list"; form: ListForm; items: string[] }
  | { kind: "text" };

/** How a list is written: `[a, b]` after its key, or `- a` lines below it. */
export type ListForm = "flow" | "block";

/** A list item: its text, and how the note writes it, with any quotes. */
interface ListItem {
  text: string;
  written: string;
  /** A block list's item line up to the item: its indent, the dash, and the space after it. */
  marker?: string;
}

interface List {
  form: ListForm;
  items: ListItem[];
  /** The marker of a block list's first item, which a new item takes. */
  marker: string;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const BLOCK_ITEM = /^([ \t]*-[ \t]+)(.*?)[ \t]*$/;

/**
 * Reads how a value shows: `true` or `false` exactly as yes or no, `YYYY-MM-DD` exactly as a date,
 * a `[a, b]` list or a list of `- a` lines whose items are plain or quoted text as a list, and
 * anything else, such as a date with a time or a list that holds a map or a comment, as text.
 *
 * @param property - The field as `readProperties` reads it.
 * @returns The value's type, with the value it holds.
 */
export function propertyType(property: Property): PropertyType {
  const { value } = property;
  if (value === "true" || value === "false") {
    return { kind: "boolean", value: value === "true" };
  }
  if (isDate(value)) {
    return { kind: "date", value };
  }
  const list = readList(property);
  return list
    ? {
        kind: "list",
        form: list.form,
        items: list.items.map((item) => item.text),
      }
    : { kind: "text" };
}

function isDate(value: string): boolean {
  const match = DATE.exec(value);
  if (!match) {
    return false;
  }
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function readList({ value, isMultiline }: Property): List | null {
  if (isMultiline) {
    const items: ListItem[] = [];
    let marker: string | null = null;
    for (const line of value.split("\n")) {
      const match = BLOCK_ITEM.exec(line);
      const item = match ? readItem(match[2]!) : null;
      if (!match || !item) {
        return null;
      }
      marker ??= match[1]!;
      items.push({ ...item, marker: match[1]! });
    }
    return { form: "block", items, marker: marker ?? "- " };
  }
  if (!value.startsWith("[") || !value.endsWith("]")) {
    return null;
  }
  const inner = value.slice(1, -1);
  if (inner.trim() === "") {
    return { form: "flow", items: [], marker: "" };
  }
  const items: ListItem[] = [];
  for (const written of splitFlowItems(inner)) {
    const item = readItem(written.trim());
    if (!item) {
      return null;
    }
    items.push(item);
  }
  return { form: "flow", items, marker: "" };
}

/** A flow list's items as written, split at the commas outside quotes. */
function splitFlowItems(inner: string): string[] {
  const items: string[] = [];
  let start = 0;
  let index = 0;
  while (index <= inner.length) {
    const quote = inner.slice(start).trimStart()[0];
    if (index === start && (quote === '"' || quote === "'")) {
      const open = inner.indexOf(quote, start);
      const close = inner.indexOf(quote, open + 1);
      index = close === -1 ? inner.length : close + 1;
    }
    const comma = inner.indexOf(",", index);
    const end = comma === -1 ? inner.length : comma;
    items.push(inner.slice(start, end));
    start = end + 1;
    index = start;
    if (comma === -1) {
      break;
    }
  }
  return items;
}

/** An item written plain or quoted; null for an empty one, or one YAML reads as a map or with a comment. */
function readItem(written: string): ListItem | null {
  const quote = written[0];
  if (quote === '"' || quote === "'") {
    // `parseFrontMatter` already refused a quoted item with anything after its closing quote.
    return written.length > 1 && written.endsWith(quote) ? { text: written.slice(1, -1), written } : null;
  }
  if (written === "" || /:(?:\s|$)|\s#/.test(written)) {
    return null;
  }
  return { text: written, written };
}

/** Characters that can't start a plain item. `-`, `?`, and `:` can, when no space follows. */
const PLAIN_START = /^(?:[,[\]{}#&*!|>'"%@`]|[-?:](?:\s|$))/;

/**
 * Plain text YAML reads as something else: a number, a yes or no (with YAML 1.1's `yes`, `no`,
 * `on`, and `off`, which many front matter readers still follow), nothing, or a date.
 */
const NOT_TEXT =
  /^(?:[-+]?(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?|0x[\da-fA-F_]+|0o?[0-7_]+|0b[01_]+|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN)|(?:true|false|yes|no|on|off|y|n|null)|~|\d{4}-\d\d?-\d\d?(?:[Tt ].*)?)$/i;

/** An item's text as YAML reads it back: plain, unless YAML would read it differently or not at all. */
function writeItem(text: string, form: ListForm): string {
  const needsQuotes =
    text === "" ||
    text !== text.trim() ||
    PLAIN_START.test(text) ||
    NOT_TEXT.test(text) ||
    /:(?:\s|$)|\s#/.test(text) ||
    (form === "flow" && /[,[\]{}]/.test(text));
  if (!needsQuotes) {
    return text;
  }
  if (!/["\\]/.test(text)) {
    return `"${text}"`;
  }
  if (!text.includes("'")) {
    return `'${text}'`;
  }
  // Holds both quotes and a backslash or double quote: only an escape writes it, which Vista reads as written.
  return `"${text.replace(/[\\"]/g, "\\$&")}"`;
}

/** The note with a list's items rewritten in the list's form, only the field's lines changing. */
function writeList(text: string, key: string, change: (items: ListItem[], list: List) => ListItem[]): string {
  const block = readBlock(text);
  const field = block?.fields.find((candidate) => candidate.key === key);
  const list = field ? readList(field) : null;
  if (!block || !field || !list) {
    return text;
  }
  const items = change(list.items, list);
  const keyOnly = field.prefix.trimEnd();
  const inline = field.prefix === keyOnly ? `${keyOnly} ` : field.prefix;
  let replacement: string[];
  if (list.form === "block" && items.length > 0) {
    replacement = [keyOnly, ...items.map((item) => (item.marker ?? list.marker) + item.written)];
  } else {
    // A block list can't be written empty, so an empty list is `[]` in either form.
    replacement = [
      `${list.form === "block" ? `${keyOnly} ` : inline}[${items.map((item) => item.written).join(", ")}]`,
    ];
  }
  return replaceLines(text, block, field.start, field.end, replacement);
}

/**
 * Adds an item at the end of a list, in the list's form, quoted only when YAML needs it.
 *
 * @param text - The note's text.
 * @param key - The list's key.
 * @param item - The item's text.
 * @returns The note's text, unchanged when it has no such field or the field isn't a list.
 */
export function addListItem(text: string, key: string, item: string): string {
  return writeList(text, key, (items, list) => [...items, { text: item, written: writeItem(item, list.form) }]);
}

/**
 * Removes a list's item, keeping the others as written.
 *
 * @param text - The note's text.
 * @param key - The list's key.
 * @param index - The item's position in the list.
 * @returns The note's text, unchanged when it has no such field or the field isn't a list.
 */
export function removeListItem(text: string, key: string, index: number): string {
  return writeList(text, key, (items) => items.filter((_, position) => position !== index));
}
