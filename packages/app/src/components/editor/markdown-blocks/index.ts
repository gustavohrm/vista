import { createCalloutView } from "./callout-view";
import { codeHighlighting, createCodeBlockView } from "./code-blocks";
import { createFootnoteReferenceView, footnoteNumbers } from "./footnotes";
import { createMathView } from "./math-view";
import type { MilkdownPlugin } from "./milkdown-plugin";
import { createToggleView } from "./toggle-view";
import type { NodeViewFactory } from "./view-kit";

export { insertFootnote } from "./footnotes";
export { markdownSyntax } from "./syntax";
export { relabel } from "./view-kit";

/**
 * The views that draw callouts, toggles, math, footnote references, and code blocks, by node name.
 *
 * @param getCopyText - Returns the function that copies a code block's text, if there is one.
 */
export function blockViews(
  getCopyText: () => ((text: string) => Promise<boolean>) | undefined,
): [string, NodeViewFactory][] {
  return [
    ["callout", createCalloutView],
    ["details", createToggleView],
    ["math_inline", createMathView],
    ["math_block", createMathView],
    ["footnote_reference", createFootnoteReferenceView],
    ["code_block", createCodeBlockView(getCopyText)],
  ];
}

/** The editor plugins the views rely on: footnote numbering and code highlighting. */
export const blockPlugins: MilkdownPlugin[] = [footnoteNumbers, codeHighlighting].flat();
