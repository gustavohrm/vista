/*
 * The slice of mdast, unified, and mdast-util-to-markdown the remark plugins here use. Their own
 * types live in packages this one doesn't depend on directly.
 */

interface Point {
  line: number;
  offset?: number;
}

/** A node of the Markdown syntax tree, as remark reads it. */
export interface MarkdownTree {
  type: string;
  value?: unknown;
  children?: MarkdownTree[];
  position?: { start: Point; end: Point };
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

/** What a remark plugin registers its syntax in. */
export interface RemarkData {
  micromarkExtensions?: unknown[];
  fromMarkdownExtensions?: unknown[];
  toMarkdownExtensions?: unknown[];
}

/** A remark plugin, which registers syntax and may return a transform of the tree it reads. */
export type RemarkPlugin = (
  this: { data: () => RemarkData },
  options?: unknown,
) => ((tree: MarkdownTree, file: unknown) => void) | void;

/** The writer's state, as a handler uses it. */
export interface ToMarkdownState {
  /** What the writer is inside of, outermost first. */
  stack: string[];
  enter: (construct: string) => () => void;
  createTracker: (info: unknown) => {
    move: (value: string) => string;
    shift: (value: number) => void;
    current: () => unknown;
  };
  containerFlow: (parent: MarkdownTree, info: unknown) => string;
  indentLines: (value: string, map: (line: string, index: number, blank: boolean) => string) => string;
  safe: (value: string, config: unknown) => string;
}

/** Writes one node of the tree as Markdown. */
export type ToMarkdownHandler = (
  node: MarkdownTree,
  parent: MarkdownTree | undefined,
  state: ToMarkdownState,
  info: { before?: string; after?: string },
) => string;

/**
 * Replaces every node of `tree` below the root with what `map` gives for it, children first, so
 * `map` sees the children already replaced.
 */
export function mapChildren(tree: MarkdownTree, map: (node: MarkdownTree) => MarkdownTree[]): void {
  if (!tree.children) {
    return;
  }
  tree.children = tree.children.flatMap((child) => {
    mapChildren(child, map);
    return map(child);
  });
}

/** The text `node` was read from, or null when the tree carries no offsets for it. */
export function sourceOf(node: MarkdownTree, text: string): string | null {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  return start === undefined || end === undefined ? null : text.slice(start, end);
}
