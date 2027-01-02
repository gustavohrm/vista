import { remarkStringifyOptionsCtx } from "@milkdown/core";

import { unescapeMarkers } from "./callout-syntax";
import { escapeMathDollars } from "./math-syntax";
import type { ToMarkdownHandler } from "./mdast";
import type { MilkdownPlugin } from "./milkdown-plugin";

/** Blocks that put a blank line before each block they hold, so dashes there can't underline the text above. */
const SPACED_CONTAINERS = new Set(["root", "blockquote", "details"]);

const writeDivider: ToMarkdownHandler = (_node, parent) =>
  parent && SPACED_CONTAINERS.has(parent.type) ? "---" : "***";

/**
 * Writes text with the escapes the constructs here need, on top of Milkdown's own text writer: a
 * `$` only where it would read as math, and no escape before an alert marker that is only text.
 * Dividers are written with dashes, as the menu and the Markdown most notes hold write them. Set in the writer's options, since a handler there wins over one a remark plugin registers.
 */
export const textEscapes: MilkdownPlugin = (ctx) => {
  ctx.update(remarkStringifyOptionsCtx, (options) => {
    const handlers = (options.handlers ?? {}) as Record<string, ToMarkdownHandler>;
    const writeText = handlers.text;
    if (!writeText) {
      throw new Error("Milkdown no longer writes text with its own handler");
    }
    const text: ToMarkdownHandler = (node, parent, state, info) =>
      escapeMathDollars(unescapeMarkers(writeText(node, parent, state, info), info.after ?? ""));
    return {
      ...options,
      handlers: { ...options.handlers, text, thematicBreak: writeDivider } as typeof options.handlers,
    };
  });
  return () => {};
};
