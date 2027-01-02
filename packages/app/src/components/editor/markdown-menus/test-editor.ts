import { defaultValueCtx, Editor, editorViewCtx, rootCtx, serializerCtx } from "@milkdown/core";
import { TextSelection, type Command } from "@milkdown/prose/state";
import type { EditorView } from "@milkdown/prose/view";

import { markdownSyntax } from "../markdown-blocks/syntax";

/** An editor with the rich view's schema, for testing commands without the component. */
export interface TestEditor {
  view: EditorView;
  /** The document as Markdown, as Save would write it. */
  markdown: () => string;
  /** Puts the cursor at the first place `text` appears, plus `offset` characters. */
  placeCursor: (text: string, offset?: number) => void;
  /** Runs a command, returning whether it applied. */
  run: (command: Command) => boolean;
  destroy: () => Promise<void>;
}

/**
 * Opens `markdown` in an editor with the rich view's schema, parser, and serializer.
 *
 * @param markdown - The note's text.
 */
export async function createTestEditor(markdown: string): Promise<TestEditor> {
  const root = document.createElement("div");
  document.body.append(root);
  const editor = Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, markdown);
    })
    .use(markdownSyntax);
  await editor.create();
  const view = editor.action((ctx) => ctx.get(editorViewCtx));
  return {
    view,
    markdown: () => editor.action((ctx) => ctx.get(serializerCtx)(view.state.doc)),
    placeCursor: (text, offset = 0) => {
      let at = -1;
      view.state.doc.descendants((node, position) => {
        if (at === -1 && node.isText && node.text!.includes(text)) {
          at = position + node.text!.indexOf(text) + offset;
        }
        return at === -1;
      });
      if (at === -1) {
        throw new Error(`"${text}" is not in the document`);
      }
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
    },
    run: (command) => command(view.state, view.dispatch, view),
    destroy: async () => {
      await editor.destroy();
      root.remove();
    },
  };
}
