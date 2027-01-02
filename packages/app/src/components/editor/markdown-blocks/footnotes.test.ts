import { defaultValueCtx, Editor, editorViewCtx, rootCtx, serializerCtx } from "@milkdown/core";
import { TextSelection } from "@milkdown/prose/state";
import { describe, expect, it } from "vitest";

import { insertFootnote } from "./footnotes";
import { markdownSyntax } from "./syntax";

/** Runs `insertFootnote` with the cursor after `before`, and returns the Markdown and the cursor's paragraph text. */
async function insertAfter(markdown: string, before: string, typed: string) {
  const editor = Editor.make().config((ctx) => {
    ctx.set(rootCtx, document.createElement("div"));
    ctx.set(defaultValueCtx, markdown);
  });
  editor.use(markdownSyntax);
  await editor.create();
  try {
    return editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      let cursor = 0;
      view.state.doc.descendants((node, position) => {
        const at = node.isText ? (node.text ?? "").indexOf(before) : -1;
        if (!cursor && at >= 0) {
          cursor = position + at + before.length;
        }
      });
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, cursor)));
      expect(insertFootnote(view.state, view.dispatch)).toBe(true);
      view.dispatch(view.state.tr.insertText(typed));
      return ctx.get(serializerCtx)(view.state.doc);
    });
  } finally {
    await editor.destroy();
  }
}

describe("insertFootnote", () => {
  it("adds a reference at the cursor and its definition at the end, with the cursor in the definition", async () => {
    expect(await insertAfter("A claim.\n\nMore text.\n", "claim", "Source.")).toBe(
      "A claim[^1].\n\nMore text.\n\n[^1]: Source.\n",
    );
  });

  it("labels it with the number after the largest one in use", async () => {
    expect(await insertAfter("One[^1] two[^3] three.\n\n[^1]: A.\n\n[^3]: C.\n", "three", "D.")).toBe(
      "One[^1] two[^3] three[^4].\n\n[^1]: A.\n\n[^3]: C.\n\n[^4]: D.\n",
    );
  });
});
