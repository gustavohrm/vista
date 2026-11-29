import { readFilterKey, splitFilterValues, tokenizeQuery, type QueryToken } from "./query";

/**
 * Reading and writing one filter in the query's text, for the Filters panel, which edits the field
 * rather than holding a query of its own, as `docs/specs/search.md`, "Filters", describes. Only
 * filters that aren't excluded are the panel's: `-in:archive` stays as typed.
 */

function filterTokens(text: string, key: string): { token: QueryToken; value: string }[] {
  return tokenizeQuery(text).flatMap((token) => {
    const filter = readFilterKey(token.raw);
    return filter && !filter.isExcluded && filter.key.toLowerCase() === key ? [{ token, value: filter.value }] : [];
  });
}

/**
 * The value of the first `key:` filter, as typed.
 *
 * @param text - The search field's text.
 * @param key - A lowercase filter key, such as `modified`.
 * @returns The value, as `<7d`, or null when the query has no such filter.
 */
export function getFilterText(text: string, key: string): string | null {
  return filterTokens(text, key)[0]?.value ?? null;
}

/**
 * The values of every `key:` filter, split at commas.
 *
 * @param text - The search field's text.
 * @param key - A lowercase filter key, such as `in`.
 * @returns The values, without quotes, in order.
 */
export function getFilterValues(text: string, key: string): string[] {
  return filterTokens(text, key).flatMap(({ value }) => splitFilterValues(value));
}

/**
 * Sets the `key:` filter: the first one takes the value where it is and any later one is removed,
 * or the filter is added at the end; a null value removes every one.
 *
 * @param text - The search field's text.
 * @param key - A lowercase filter key.
 * @param value - The value as it is written, as from {@link joinFilterValues}, or null.
 * @returns The new text.
 */
export function setFilterText(text: string, key: string, value: string | null): string {
  const found = filterTokens(text, key);
  const written = value === null ? null : `${key}:${value}`;
  if (found.length === 0) {
    if (written === null) {
      return text;
    }
    // A phrase still being typed, as `"weekly plan`, would take in what follows it, so the filter goes before it.
    const last = tokenizeQuery(text).at(-1);
    if (last && (last.raw.match(/"/gu) ?? []).length % 2 === 1) {
      return `${text.slice(0, last.start)}${written} ${text.slice(last.start)}`;
    }
    const rest = text.trimEnd();
    return rest === "" ? written : `${rest} ${written}`;
  }
  let next = text;
  // From the end, so the earlier tokens' positions still hold.
  for (let index = found.length - 1; index >= 0; index -= 1) {
    const { start, end } = found[index]!.token;
    if (index === 0 && written !== null) {
      next = next.slice(0, start) + written + next.slice(end);
    } else {
      next = removeToken(next, start, end);
    }
  }
  return next;
}

/** Removes a token with the spaces after it, or before it when it ends the text. */
function removeToken(text: string, start: number, end: number): string {
  const after = text.slice(end).match(/^\s*/u)![0].length;
  if (end + after < text.length) {
    return text.slice(0, start) + text.slice(end + after);
  }
  const before = text.slice(0, start).match(/\s*$/u)![0].length;
  return text.slice(0, start - before);
}

/**
 * Writes values as one filter value, quoting each that holds a space, a comma, or a quote. A quote
 * can't be written inside a value, so it is left out.
 *
 * @param values - The values, as folder names.
 * @returns The value, as `work,"my notes"`.
 */
export function joinFilterValues(values: readonly string[]): string {
  return values.map((value) => (/[\s,"]/u.test(value) ? `"${value.replaceAll('"', "")}"` : value)).join(",");
}
