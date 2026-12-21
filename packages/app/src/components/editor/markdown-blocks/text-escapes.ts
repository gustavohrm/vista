import { remarkStringifyOptionsCtx } from "@milkdown/core";

import { unescapeMarkers } from "./callout-syntax";
import { escapeMathDollars } from "./math-syntax";
import type { ToMarkdownHandler } from "./mdast";
import type { MilkdownPlugin } from "./milkdown-plugin";

/**
 * Writes text with the escapes the constructs here need, on top of Milkdown's own text writer: a
 * `$` only where it would read as math, and no escape before an alert marker that is only text.
 * Set in the writer's options, since a handler there wins over one a remark plugin registers.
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
    return { ...options, handlers: { ...options.handlers, text } as typeof options.handlers };
  });
  return () => {};
};
