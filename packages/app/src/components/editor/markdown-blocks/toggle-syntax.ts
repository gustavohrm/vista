import { $nodeSchema, $remark } from "@milkdown/utils";

import type { MarkdownTree, RemarkPlugin, ToMarkdownHandler } from "./mdast";
import type { MilkdownPlugin } from "./milkdown-plugin";

/*
 * A toggle is written exactly as:
 *
 *   <details>
 *   <summary>Title</summary>
 *
 *   Body in Markdown.
 *
 *   </details>
 *
 * CommonMark reads the first two lines as one HTML block, the body as Markdown, and the last line as
 * another HTML block, so a toggle is those siblings, with a blank line before and after the body.
 * The summary is plain text, so it holds no `<` or `>`.
 */
const OPENING = /^<details( open)?>\r?\n<summary>([^<>\r\n]*)<\/summary>$/;
const CLOSING = "</details>";

/**
 * The HTML `node` holds as a block. Milkdown's own transform, which runs before this one, wraps an
 * HTML block in a paragraph, since its HTML node is inline.
 */
function htmlOf(node: MarkdownTree | undefined): string | null {
  const html = node?.type === "paragraph" && node.children?.length === 1 ? node.children[0] : node;
  return html?.type === "html" && typeof html.value === "string" ? html.value : null;
}

/** Whether a blank line separates `node` from the node before it, as far as the tree tells. */
function isAfterBlankLine(node: MarkdownTree, previous: MarkdownTree): boolean {
  const end = previous.position?.end.line;
  const start = node.position?.start.line;
  return end === undefined || start === undefined || start > end + 1;
}

/** Decodes the two entities a summary is written with, for the `<` and `>` it can't hold as they are. */
function decodeSummary(text: string): string {
  return text.replaceAll("&lt;", "<").replaceAll("&gt;", ">");
}

function encodeSummary(text: string): string {
  return text.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * The index of the `</details>` that closes a toggle opened at `start` of `siblings`, counting the
 * `<details>` blocks between them, or -1 when none closes it.
 */
function closingIndex(siblings: MarkdownTree[], start: number): number {
  let depth = 0;
  for (let index = start + 1; index < siblings.length; index++) {
    const html = htmlOf(siblings[index]);
    if (html === null) {
      continue;
    }
    if (html === CLOSING) {
      if (depth === 0) {
        return index;
      }
      depth--;
    } else if (html.startsWith("<details") && !html.includes(CLOSING)) {
      depth++;
    }
  }
  return -1;
}

/** Reads the toggles among `siblings`, and in every node below them. */
function readToggles(siblings: MarkdownTree[]): MarkdownTree[] {
  const read: MarkdownTree[] = [];
  for (let index = 0; index < siblings.length; index++) {
    const node = siblings[index]!;
    const opening = OPENING.exec(htmlOf(node) ?? "");
    const end = opening ? closingIndex(siblings, index) : -1;
    const body = siblings.slice(index + 1, end);
    const closing = siblings[end];
    const isToggle =
      opening &&
      closing &&
      (body.length === 0 || isAfterBlankLine(body[0]!, node)) &&
      isAfterBlankLine(closing, body.at(-1) ?? node);
    if (!isToggle) {
      if (node.children) {
        node.children = readToggles(node.children);
      }
      read.push(node);
      continue;
    }
    read.push({
      type: "details",
      isOpen: opening[1] !== undefined,
      summary: decodeSummary(opening[2] ?? ""),
      children: readToggles(body),
      position: node.position && closing.position && { start: node.position.start, end: closing.position.end },
    });
    index = end;
  }
  return read;
}

const writeToggle: ToMarkdownHandler = (node, _parent, state, info) => {
  const head = `<details${node.isOpen ? " open" : ""}>\n<summary>${encodeSummary(String(node.summary))}</summary>`;
  const body = state.containerFlow(node, info);
  return body ? `${head}\n\n${body}\n\n${CLOSING}` : `${head}\n\n${CLOSING}`;
};

const remarkToggle = $remark("remarkToggle", () => {
  const plugin: RemarkPlugin = function (this) {
    const data = this.data();
    (data.toMarkdownExtensions ??= []).push({ handlers: { details: writeToggle } });
    return (tree: MarkdownTree) => {
      tree.children = readToggles(tree.children ?? []);
    };
  };
  return plugin as never;
});

export const toggleSummarySchema = $nodeSchema("details_summary", () => ({
  content: "text*",
  marks: "",
  defining: true,
  parseDOM: [{ tag: "div[data-type=details_summary]" }],
  toDOM: () => ["div", { "data-type": "details_summary", class: "markdown-toggle-summary" }, 0],
  // Read and written by the toggle itself, as the text of its `<summary>`.
  parseMarkdown: { match: () => false, runner: () => {} },
  toMarkdown: { match: () => false, runner: () => {} },
}));

export const toggleSchema = $nodeSchema("details", () => ({
  group: "block",
  content: "details_summary block+",
  defining: true,
  attrs: { open: { default: false, validate: "boolean" } },
  parseDOM: [
    { tag: "div[data-type=details]", getAttrs: (dom) => ({ open: (dom as HTMLElement).dataset.open === "true" }) },
  ],
  toDOM: (node) => ["div", { "data-type": "details", "data-open": String(node.attrs.open) }, 0],
  parseMarkdown: {
    match: ({ type }) => type === "details",
    runner: (state, node, type) => {
      const { nodes } = state.schema;
      state.openNode(type, { open: node.isOpen === true });
      state.openNode(nodes.details_summary!);
      if (node.summary) {
        state.addText(String(node.summary));
      }
      state.closeNode();
      if (node.children?.length) {
        state.next(node.children);
      } else {
        // An empty body still holds a line to type it in, which is written as nothing.
        state.openNode(nodes.paragraph!).closeNode();
      }
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "details",
    runner: (state, node) => {
      const summary = node.firstChild?.textContent ?? "";
      state.openNode("details", undefined, { isOpen: node.attrs.open, summary });
      node.content.forEach((child, _offset, index) => {
        const isEmptyBody = node.childCount === 2 && child.type.name === "paragraph" && child.content.size === 0;
        if (index > 0 && !isEmptyBody) {
          state.next(child);
        }
      });
      state.closeNode();
    },
  },
}));

/** The toggle's syntax: the remark plugin and the nodes. */
export const toggleSyntax: MilkdownPlugin[] = [remarkToggle, toggleSummarySchema, toggleSchema].flat();
