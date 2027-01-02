import { $nodeSchema, $remark } from "@milkdown/utils";

import type { MarkdownTree, RemarkPlugin, ToMarkdownHandler } from "./mdast";
import { mapChildren } from "./mdast";
import type { MilkdownPlugin } from "./milkdown-plugin";

/** The five alert types GitHub shows, in the upper case a type chosen from the menu is written in. */
export const CALLOUT_TYPES = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"] as const;

export type CalloutType = (typeof CALLOUT_TYPES)[number];

const MARKER = /^\[!([a-z]+)\]$/i;

/** The callout type a marker as written names, in any case of letters, or null for another word. */
export function calloutTypeOf(marker: string): CalloutType | null {
  const upper = marker.toUpperCase();
  return CALLOUT_TYPES.find((type) => type === upper) ?? null;
}

/** The word of `[!WORD]`, when `text` is exactly a marker of one of the five types. */
function markerOf(text: unknown): string | null {
  const word = typeof text === "string" ? MARKER.exec(text)?.[1] : undefined;
  return word && calloutTypeOf(word) ? word : null;
}

/**
 * Reads a quote whose first line is exactly an alert marker as a callout. The marker is kept as
 * written, and so is whether a blank line separates it from the body, so the quote is written back
 * as it was read. The marker must be the text as written: an escaped `\[!NOTE]` stays a quote.
 */
function readCallout(quote: MarkdownTree, text: string): MarkdownTree {
  const [first, ...rest] = quote.children ?? [];
  const [lead, next, ...inline] = first?.type === "paragraph" ? (first.children ?? []) : [];
  if (!first || lead?.type !== "text" || typeof lead.value !== "string") {
    return quote;
  }
  const offset = lead.position?.start.offset;
  if (offset !== undefined && text[offset] !== "[") {
    return quote;
  }
  const lineEnd = /\r?\n|\r/.exec(lead.value);
  const marker = markerOf(lineEnd ? lead.value.slice(0, lineEnd.index) : lead.value);
  if (!marker) {
    return quote;
  }

  const callout = (children: MarkdownTree[], isSeparate: boolean): MarkdownTree => ({
    type: "callout",
    marker,
    isSeparate,
    children,
    position: quote.position,
  });
  // The marker is the paragraph's first line, and the body goes on in the same paragraph.
  if (lineEnd) {
    const after = lead.value.slice(lineEnd.index + lineEnd[0].length);
    const body = after ? [{ ...lead, value: after }] : [];
    return callout([{ ...first, children: [...body, ...(next ? [next] : []), ...inline] }, ...rest], false);
  }
  if (next?.type === "break") {
    return callout([{ ...first, children: inline }, ...rest], false);
  }
  if (next) {
    return quote;
  }
  // The marker is a paragraph of its own; a blank line between it and the body is kept.
  const markerLine = first.position?.end.line;
  const bodyLine = rest[0]?.position?.start.line;
  const isSeparate = markerLine !== undefined && bodyLine !== undefined && bodyLine > markerLine + 1;
  return callout(rest, isSeparate);
}

/** Writes a callout as the quote it was read from: the marker line, then the body. */
const writeCallout: ToMarkdownHandler = (node, _parent, state, info) => {
  const exit = state.enter("blockquote");
  const tracker = state.createTracker(info);
  tracker.move("> ");
  tracker.shift(2);
  const body = state.containerFlow(node, tracker.current());
  exit();
  const marker = `[!${String(node.marker)}]`;
  const value = body ? `${marker}${node.isSeparate ? "\n\n" : "\n"}${body}` : marker;
  return state.indentLines(value, (line, _index, blank) => `>${blank ? "" : " "}${line}`);
};

const remarkCallout = $remark("remarkCallout", () => {
  const plugin: RemarkPlugin = function (this) {
    const data = this.data();
    (data.toMarkdownExtensions ??= []).push({ handlers: { callout: writeCallout } });
    return (tree: MarkdownTree, file: unknown) => {
      const text = String(file);
      mapChildren(tree, (node) => [node.type === "blockquote" ? readCallout(node, text) : node]);
    };
  };
  return plugin as never;
});

/**
 * Leaves a marker such as `[!INFO]`, or a `[^]` that names no footnote, as it was written. The writer escapes
 * every `[` in text, since one could start a link, but one of these followed by nothing that would make it a link
 * is text in any tool.
 *
 * @param text - Text as the writer escaped it.
 * @param after - What the writer puts right after the text.
 * @returns The text, with the escape before each such marker removed.
 */
export function unescapeMarkers(text: string, after: string): string {
  return text.replace(/\\\[(![a-z]+\]|\^\])(?=(.?))/gi, (escaped, rest: string, next: string, at: number) => {
    const following = next || (at + escaped.length === text.length ? after[0] : "");
    return following && /[([:]/.test(following) ? escaped : `[${rest}`;
  });
}

export const calloutSchema = $nodeSchema("callout", () => ({
  group: "block",
  content: "block+",
  defining: true,
  attrs: {
    marker: { default: "NOTE", validate: "string" },
    isSeparate: { default: false, validate: "boolean" },
  },
  parseDOM: [
    {
      tag: "div[data-type=callout]",
      getAttrs: (dom) => ({ marker: (dom as HTMLElement).dataset.marker ?? "NOTE" }),
    },
  ],
  toDOM: (node) => ["div", { "data-type": "callout", "data-marker": node.attrs.marker }, 0],
  parseMarkdown: {
    match: ({ type }) => type === "callout",
    runner: (state, node, type) => {
      state.openNode(type, { marker: node.marker, isSeparate: node.isSeparate === true });
      if (node.children?.length) {
        state.next(node.children);
      } else {
        // A callout with no body still holds a line to type it in, which is written as nothing.
        state.openNode(state.schema.nodes.paragraph!).closeNode();
      }
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "callout",
    runner: (state, node) => {
      state.openNode("callout", undefined, { marker: node.attrs.marker, isSeparate: node.attrs.isSeparate });
      const only = node.childCount === 1 ? node.firstChild : null;
      if (!(only?.type.name === "paragraph" && only.content.size === 0)) {
        state.next(node.content);
      }
      state.closeNode();
    },
  },
}));

/** The callout's syntax: the remark plugin and the node. */
export const calloutSyntax: MilkdownPlugin[] = [remarkCallout, calloutSchema].flat();
