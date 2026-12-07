import { createFindPattern, findMatches, type FindQuery } from "../../domain/find";
import { createReplacer, type Replacer } from "../../domain/search/replace";
import { NO_FIND_RESULT, type FindResult, type FindTarget } from "./find-target";

const MATCH_HIGHLIGHT = "vista-find";
const CURRENT_HIGHLIGHT = "vista-find-current";

/** A match in rendered text, or a form field whose value matches, such as a CSV table cell. */
export type DomMatch = { range: Range } | { field: HTMLInputElement | HTMLTextAreaElement };

/**
 * What a match becomes: for text, the text that takes the match's place; for a field, the field's
 * whole new value, with every match in it replaced.
 */
export interface DomEdit {
  match: DomMatch;
  text: string;
}

/** The editor behind a rendered view, which changes the document for a replace. */
export interface RenderedTextEditor {
  /**
   * Whether a match is text the document holds, rather than text the view shows around it, such
   * as a note's properties.
   */
  canReplace: (match: DomMatch) => boolean;
  /** Makes every edit as one change, and has the view show it before returning. */
  replace: (edits: readonly DomEdit[]) => void;
}

/**
 * Finds text in a rendered view, such as rendered Markdown or the CSV table. Text matches are
 * painted with the CSS Custom Highlight API, so the view's DOM, which its editor owns, is left
 * alone; matching form fields are marked with `data-find-match`. A match must lie within one text
 * node, so a phrase split by formatting, such as half in bold, is not found. Replacing goes through
 * the view's editor, so it reaches the document like any other edit.
 *
 * @param getRoot - Returns the element holding the view, or null when it isn't mounted.
 * @param getEditor - Returns the view's editor, or null when the view only finds.
 */
export function createDomFindTarget(
  getRoot: () => HTMLElement | null,
  getEditor: () => RenderedTextEditor | null = () => null,
): FindTarget {
  let matches: DomMatch[] = [];
  let current = -1;
  let lastQuery: FindQuery | null = null;

  const result = (): FindResult => ({
    total: matches.length,
    current: current >= 0 ? current + 1 : null,
    invalid: false,
  });

  const select = (index: number): FindResult => {
    if (matches.length === 0) {
      current = -1;
      return result();
    }
    current = (index + matches.length) % matches.length;
    paint(matches, current);
    scrollToMatch(matches[current]);
    return result();
  };

  /** Finds the matches again, after an edit changed the text, without moving to one. */
  const rescan = (pattern: RegExp) => {
    clearPaint(matches);
    const root = getRoot();
    matches = root ? collectMatches(root, pattern) : [];
  };

  /** Selects the first match from `from` on, wrapping, that the editor can replace. */
  const selectReplaceable = (editor: RenderedTextEditor, from: number): FindResult => {
    for (let step = 0; step < matches.length; step++) {
      const index = (from + step) % matches.length;
      if (editor.canReplace(matches[index]!)) {
        return select(index);
      }
    }
    return result();
  };

  const target: FindTarget = {
    get canReplace() {
      return getEditor() !== null;
    },
    // Rendered text has no selection to keep, so searching again is how matches follow an edit.
    refresh: () => (lastQuery ? target.search(lastQuery) : result()),
    search: (query) => {
      const root = getRoot();
      const pattern = createFindPattern(query);
      const isSameQuery = lastQuery !== null && isEqualQuery(lastQuery, query);
      lastQuery = query;
      clearPaint(matches);
      matches = root && pattern ? collectMatches(root, pattern) : [];
      if (!pattern) {
        current = -1;
        return { ...NO_FIND_RESULT, invalid: query.text !== "" };
      }
      // The same query runs again after the text changes; keep the reader's place then.
      return select(isSameQuery ? Math.min(Math.max(current, 0), matches.length - 1) : 0);
    },
    findNext: () => select(current + 1),
    findPrevious: () => select(current - 1),
    replace: (replacement) => {
      const editor = getEditor();
      const pattern = lastQuery && createFindPattern(lastQuery);
      const match = matches[current];
      if (!editor || !lastQuery || !pattern || !match) {
        return result();
      }
      // A match the editor can't change, such as one in a note's properties, is passed over.
      if (!editor.canReplace(match)) {
        return selectReplaceable(editor, current + 1);
      }
      const edit = toEdit(match, pattern, createFindReplacer(lastQuery, replacement));
      editor.replace([edit]);
      rescan(pattern);
      // The matches before this one are unchanged; any the new text holds are passed, as the raw view
      // does, so replacing `a` with `aa` moves on rather than replacing the same place again.
      const added =
        "range" in match ? findMatches(edit.text, pattern).length : findMatches(edit.text, pattern).length > 0 ? 1 : 0;
      if (matches.length === 0) {
        current = -1;
        return result();
      }
      return selectReplaceable(editor, (current + added) % matches.length);
    },
    replaceAll: (replacement) => {
      const editor = getEditor();
      const pattern = lastQuery && createFindPattern(lastQuery);
      if (!editor || !lastQuery || !pattern) {
        return result();
      }
      const replacer = createFindReplacer(lastQuery, replacement);
      const edits = matches
        .filter((match) => editor.canReplace(match))
        .map((match) => toEdit(match, pattern, replacer));
      if (edits.length === 0) {
        return result();
      }
      editor.replace(edits);
      rescan(pattern);
      current = -1;
      paint(matches, current);
      return result();
    },
    clear: () => {
      clearPaint(matches);
      matches = [];
      current = -1;
      lastQuery = null;
    },
    // The editable text first, before fields above it such as a note's properties.
    focus: () => {
      const root = getRoot();
      (
        root?.querySelector<HTMLElement>("[contenteditable='true']") ??
        root?.querySelector<HTMLElement>("input, textarea")
      )?.focus();
    },
  };
  return target;
}

/** Builds what a match becomes, as the raw view's replace does; see `createReplacer`. */
function createFindReplacer(query: FindQuery, replacement: string): Replacer {
  return createReplacer({
    replacement,
    pattern: query.regexp ? query.text : null,
    isMatchCase: query.caseSensitive,
    isWholeWord: query.wholeWord,
  });
}

function toEdit(match: DomMatch, pattern: RegExp, replacer: Replacer): DomEdit {
  if ("range" in match) {
    const text = match.range.startContainer.textContent ?? "";
    return { match, text: replacer(text, match.range.startOffset, match.range.toString()) };
  }
  const { value } = match.field;
  let next = "";
  let end = 0;
  for (const { from, to } of findMatches(value, pattern)) {
    next += value.slice(end, from) + replacer(value, from, value.slice(from, to));
    end = to;
  }
  return { match, text: next + value.slice(end) };
}

function isEqualQuery(a: FindQuery, b: FindQuery): boolean {
  return (
    a.text === b.text && a.caseSensitive === b.caseSensitive && a.wholeWord === b.wholeWord && a.regexp === b.regexp
  );
}

function collectMatches(root: HTMLElement, pattern: RegExp): DomMatch[] {
  const matches: DomMatch[] = [];
  // Controls and `data-find-skip` regions, such as the CSV table's buttons and headings, are not file text.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) =>
      node instanceof HTMLElement && (node instanceof HTMLButtonElement || node.hasAttribute("data-find-skip"))
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
      if (findMatches(node.value, pattern).length > 0) {
        matches.push({ field: node });
      }
    } else if (node.nodeType === Node.TEXT_NODE) {
      for (const { from, to } of findMatches(node.textContent ?? "", pattern)) {
        const range = document.createRange();
        range.setStart(node, from);
        range.setEnd(node, to);
        matches.push({ range });
      }
    }
  }
  return matches;
}

function supportsHighlights(): boolean {
  return typeof Highlight !== "undefined" && typeof CSS !== "undefined" && "highlights" in CSS;
}

function paint(matches: readonly DomMatch[], current: number) {
  const others: Range[] = [];
  const selected: Range[] = [];
  matches.forEach((match, index) => {
    if ("range" in match) {
      (index === current ? selected : others).push(match.range);
    } else {
      match.field.setAttribute("data-find-match", index === current ? "current" : "");
    }
  });
  if (supportsHighlights()) {
    CSS.highlights.set(MATCH_HIGHLIGHT, new Highlight(...others));
    CSS.highlights.set(CURRENT_HIGHLIGHT, new Highlight(...selected));
  }
}

function clearPaint(matches: readonly DomMatch[]) {
  for (const match of matches) {
    if ("field" in match) {
      match.field.removeAttribute("data-find-match");
    }
  }
  if (supportsHighlights()) {
    CSS.highlights.delete(MATCH_HIGHLIGHT);
    CSS.highlights.delete(CURRENT_HIGHLIGHT);
  }
}

function scrollToMatch(match: DomMatch | undefined) {
  const element = match && ("range" in match ? match.range.startContainer.parentElement : match.field);
  // jsdom does not implement scrolling.
  element?.scrollIntoView?.({ block: "center", inline: "nearest" });
}
