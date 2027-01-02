import { $nodeSchema, $remark } from "@milkdown/utils";
import remarkMath from "remark-math";

import type { MarkdownTree, RemarkData, RemarkPlugin, ToMarkdownHandler } from "./mdast";
import { mapChildren, sourceOf } from "./mdast";
import {
  BACKSLASH,
  DOLLAR,
  isDigit,
  isLineEnding,
  isSpace,
  type Code,
  type Construct,
  type Effects,
  type State,
  type SyntaxExtension,
  type TokenizeContext,
} from "./micromark";
import type { MilkdownPlugin } from "./milkdown-plugin";

/*
 * Inline math follows Pandoc's rule, so that prices aren't read as math: a `$` opens math only when
 * the character after it isn't a space, and closes it only when the character before it isn't a
 * space and the one after it isn't a digit. A `$$` inside a line is neither, and math ends at the
 * end of its line. A backslash keeps the character after it, so `\$` inside math doesn't close it.
 *
 * The token names are remark-math's own, so its reading of them builds the `inlineMath` node.
 */
function tokenizeMathText(this: TokenizeContext, effects: Effects, ok: State, nok: State): State {
  const previous = this.previous;
  let isAfterSpace = false;

  const start: State = (code) => {
    if (previous === DOLLAR) {
      return nok(code);
    }
    effects.enter("mathText");
    effects.enter("mathTextSequence");
    effects.consume(code);
    effects.exit("mathTextSequence");
    return afterOpening;
  };

  const afterOpening: State = (code) => {
    if (code === null || code === DOLLAR || isSpace(code) || isLineEnding(code)) {
      return nok(code);
    }
    effects.enter("mathTextData");
    return data(code);
  };

  const data: State = (code) => {
    if (code === null || isLineEnding(code)) {
      return nok(code);
    }
    if (code === DOLLAR && !isAfterSpace) {
      return effects.check(closingDollar, closing, other)(code);
    }
    return other(code);
  };

  const other: State = (code) => {
    isAfterSpace = isSpace(code);
    effects.consume(code);
    return code === BACKSLASH ? escaped : data;
  };

  const escaped: State = (code) => {
    if (code === null || isLineEnding(code)) {
      return data(code);
    }
    isAfterSpace = false;
    effects.consume(code);
    return data;
  };

  const closing: State = (code) => {
    effects.exit("mathTextData");
    effects.enter("mathTextSequence");
    effects.consume(code);
    effects.exit("mathTextSequence");
    effects.exit("mathText");
    return ok;
  };

  return start;
}

/** A `$` that closes math: the character after it is neither a digit nor another `$`. */
const closingDollar: Construct = {
  partial: true,
  tokenize(effects, ok, nok) {
    const start: State = (code) => {
      effects.enter("mathTextCheck");
      effects.consume(code);
      effects.exit("mathTextCheck");
      return after;
    };
    const after: State = (code) => (isDigit(code) || code === DOLLAR ? nok(code) : ok(code));
    return start;
  },
};

const mathText: Construct = { name: "mathText", tokenize: tokenizeMathText };

/** A line that is `$$` and nothing else but spaces, as a math block opens. */
const bareFence: Construct = {
  partial: true,
  tokenize(effects, ok, nok) {
    let size = 0;
    const start: State = (code) => {
      effects.enter("mathFlowCheck");
      return sequence(code);
    };
    const sequence: State = (code) => {
      if (code === DOLLAR) {
        size++;
        effects.consume(code);
        return sequence;
      }
      return size === 2 ? rest(code) : nok(code);
    };
    const rest: State = (code: Code) => {
      if (isSpace(code)) {
        effects.consume(code);
        return rest;
      }
      effects.exit("mathFlowCheck");
      return code === null || isLineEnding(code) ? ok(code) : nok(code);
    };
    return start;
  },
};

/**
 * remark-math's math block, opened only by a bare `$$` line: a fence with text after it, such as
 * `$$ is a sign`, stays the paragraph it is today.
 */
function bareMathFlow(mathFlow: Construct): Construct {
  return {
    ...mathFlow,
    tokenize(effects, ok, nok) {
      return effects.check(bareFence, mathFlow.tokenize.call(this, effects, ok, nok), nok);
    },
  };
}

/** The last line of a math block's source is its closing fence, unless the block was never closed. */
function isClosed(source: string): boolean {
  const lines = source.split(/\r?\n|\r/);
  return lines.length > 1 && /^[\t >]*\$\$[\t ]*$/.test(lines.at(-1) ?? "");
}

/*
 * A math block that is never closed runs to the end of its container, the way an unclosed code
 * fence does, which would swallow the rest of a note that only has a `$$` line. It is kept as the
 * HTML node Milkdown shows as written, so it is written back as it was; that node is inline, so it
 * goes in a paragraph, as Milkdown's own transform puts an HTML block.
 */
function keepUnclosedMath(tree: MarkdownTree, text: string): void {
  mapChildren(tree, (node) => {
    if (node.type !== "math") {
      return [node];
    }
    const source = sourceOf(node, text);
    if (source === null || isClosed(source)) {
      return [node];
    }
    const value = typeof node.value === "string" && node.value ? `$$\n${node.value}` : "$$";
    return [{ type: "paragraph", children: [{ type: "html", value }], position: node.position }];
  });
}

/** Writes inline math between single dollars, as Pandoc's rule reads it. */
const inlineMath: ToMarkdownHandler = (node) => `$${String(node.value ?? "")}$`;

/**
 * Math as remark-math reads and writes it, with Pandoc's rule for inline math in place of its own,
 * and without the escapes its writer adds to every `$`: {@link escapeMathDollars} adds one only
 * where a `$` would otherwise be read as math.
 */
const remarkVistaMath = $remark("remarkVistaMath", () => {
  const plugin: RemarkPlugin = function (this) {
    // A single dollar is off, so remark-math's own inline reading never sees one; it is replaced below anyway.
    (remarkMath as unknown as RemarkPlugin).call(this, { singleDollarTextMath: false });
    const data: RemarkData = this.data();
    const syntax = data.micromarkExtensions?.pop() as SyntaxExtension | undefined;
    const writer = data.toMarkdownExtensions?.pop() as { handlers: Record<string, ToMarkdownHandler> } | undefined;
    const mathFlow = syntax?.flow?.[DOLLAR];
    if (!mathFlow || !writer?.handlers.math) {
      throw new Error("remark-math no longer registers its math block where Vista expects it");
    }
    data.micromarkExtensions?.push({ flow: { [DOLLAR]: bareMathFlow(mathFlow) }, text: { [DOLLAR]: mathText } });
    data.toMarkdownExtensions?.push({
      // Text that is only `$$` would open a math block.
      unsafe: [{ atBreak: true, character: "$", after: "\\$[\\t ]*(?:[\\r\\n]|$)" }],
      handlers: { math: writer.handlers.math, inlineMath },
    });
    return (tree: MarkdownTree, file: unknown) => keepUnclosedMath(tree, String(file));
  };
  return plugin as never;
});

/** Whether the `$` at `index` of `text` opens math, as {@link tokenizeMathText} reads it. */
function opensAt(text: string, index: number): boolean {
  const next = text[index + 1];
  return text[index - 1] !== "$" && next !== undefined && next !== "$" && !/\s/.test(next);
}

/** The index of the `$` that closes math opened at `index`, or -1 when none does on its line. */
function closerOf(text: string, index: number): number {
  for (let at = index + 1; at < text.length; at++) {
    const char = text[at];
    if (char === "\n" || char === "\r") {
      return -1;
    }
    if (char === "\\") {
      at++;
    } else if (char === "$" && !/[\t ]/.test(text[at - 1] ?? "") && !/[0-9$]/.test(text[at + 1] ?? "")) {
      return at;
    }
  }
  return -1;
}

/**
 * Escapes the dollars of `text`, Markdown already written, that would be read as math, and leaves
 * every other `$` as it is, so `Prices: $5 and $10.` is written as it was read.
 *
 * @param text - Text as the writer escaped it, which never escapes a `$` itself.
 * @returns The text, with a backslash before each `$` that would open or close math.
 */
export function escapeMathDollars(text: string): string {
  const escaped = new Set<number>();
  for (let at = 0; at < text.length; at++) {
    if (text[at] === "\\") {
      at++;
    } else if (text[at] === "$" && opensAt(text, at)) {
      const closer = closerOf(text, at);
      if (closer !== -1) {
        escaped.add(at).add(closer);
        at = closer;
      }
    }
  }
  return escaped.size === 0 ? text : [...text].map((char, at) => (escaped.has(at) ? `\\${char}` : char)).join("");
}

export const mathInlineSchema = $nodeSchema("math_inline", () => ({
  group: "inline",
  inline: true,
  atom: true,
  attrs: { value: { default: "", validate: "string" } },
  parseDOM: [
    { tag: "span[data-type=math_inline]", getAttrs: (dom) => ({ value: (dom as HTMLElement).dataset.value ?? "" }) },
  ],
  toDOM: (node) => ["span", { "data-type": "math_inline", "data-value": node.attrs.value }, node.attrs.value],
  leafText: (node) => node.attrs.value,
  parseMarkdown: {
    match: ({ type }) => type === "inlineMath",
    runner: (state, node, type) => {
      state.addNode(type, { value: String(node.value ?? "") });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "math_inline",
    runner: (state, node) => {
      state.addNode("inlineMath", undefined, node.attrs.value);
    },
  },
}));

export const mathBlockSchema = $nodeSchema("math_block", () => ({
  group: "block",
  atom: true,
  defining: true,
  attrs: { value: { default: "", validate: "string" } },
  parseDOM: [
    { tag: "div[data-type=math_block]", getAttrs: (dom) => ({ value: (dom as HTMLElement).dataset.value ?? "" }) },
  ],
  toDOM: (node) => ["div", { "data-type": "math_block", "data-value": node.attrs.value }, node.attrs.value],
  parseMarkdown: {
    match: ({ type }) => type === "math",
    runner: (state, node, type) => {
      state.addNode(type, { value: String(node.value ?? "") });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "math_block",
    runner: (state, node) => {
      state.addNode("math", undefined, node.attrs.value);
    },
  },
}));

/** Math's syntax: the remark plugin and the two nodes. */
export const mathSyntax: MilkdownPlugin[] = [remarkVistaMath, mathInlineSchema, mathBlockSchema].flat();
