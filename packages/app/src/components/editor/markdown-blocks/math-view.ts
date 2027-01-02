import { Selection } from "@milkdown/prose/state";
import type { EditorView } from "@milkdown/prose/view";
import type katexModule from "katex";

import { isWithin, label, type NodeViewFactory } from "./view-kit";

type Katex = typeof katexModule;

let katexLoad: Promise<Katex> | null = null;

/** Loads KaTeX and its styles the first time a note shows math, so a note without math costs nothing more. */
function loadKatex(): Promise<Katex> {
  const load = async () => {
    const [katex] = await Promise.all([import("katex"), import("katex/dist/katex.min.css")]);
    return katex.default;
  };
  katexLoad ??= load();
  return katexLoad;
}

/**
 * Renders TeX into `target`. TeX KaTeX can't render shows as its source, marked for the error
 * colour, with KaTeX's message as a tooltip.
 */
function renderTex(katex: Katex, host: HTMLElement, target: HTMLElement, tex: string, isBlock: boolean): void {
  try {
    katex.render(tex, target, { displayMode: isBlock, throwOnError: true });
    host.removeAttribute("data-error");
    host.removeAttribute("title");
  } catch (error) {
    target.textContent = tex;
    host.dataset.error = "";
    host.title = error instanceof Error ? error.message : String(error);
  }
}

/**
 * Draws math rendered with KaTeX. Clicking it shows its TeX in a field in place, which writes back
 * and renders again when it loses focus or on Escape; Enter does the same for inline math. Inline
 * math left empty is removed.
 */
export const createMathView: NodeViewFactory = (initialNode, view, getPos) => {
  let node = initialNode;
  const isBlock = node.type.name === "math_block";
  const dom = document.createElement(isBlock ? "div" : "span");
  const output = document.createElement(isBlock ? "div" : "span");
  let field: HTMLInputElement | HTMLTextAreaElement | null = null;

  dom.className = "markdown-math";
  dom.dataset.display = isBlock ? "block" : "inline";
  output.className = "markdown-math-output";
  dom.append(output);

  const render = () => {
    const tex = String(node.attrs.value);
    output.textContent = tex;
    const show = async () => {
      let katex: Katex;
      try {
        katex = await loadKatex();
      } catch (error) {
        console.error("Failed to load KaTeX:", error);
        return;
      }
      // Drawn only if the math is still what it was and isn't being edited.
      if (String(node.attrs.value) === tex && !field) {
        renderTex(katex, dom, output, tex, isBlock);
      }
    };
    void show();
  };
  render();

  const commit = () => {
    if (!field) {
      return;
    }
    const tex = field.value;
    field.remove();
    field = null;
    output.hidden = false;
    const position = getPos();
    if (position !== undefined && view.state.doc.nodeAt(position) === node) {
      write(view, position, tex);
    }
    render();
    view.focus();
  };

  const write = (editor: EditorView, position: number, tex: string) => {
    const { tr } = editor.state;
    if (tex === String(node.attrs.value)) {
      editor.dispatch(tr.setSelection(selectionAfter(editor, position)));
    } else if (tex === "" && !isBlock) {
      editor.dispatch(tr.delete(position, position + node.nodeSize));
    } else {
      editor.dispatch(tr.setNodeMarkup(position, undefined, { ...node.attrs, value: tex }));
    }
  };

  const edit = () => {
    if (field) {
      return;
    }
    field = document.createElement(isBlock ? "textarea" : "input");
    field.className = "markdown-math-field";
    field.value = String(node.attrs.value);
    field.spellcheck = false;
    label(field, "markdown.tex");
    if (field instanceof HTMLTextAreaElement) {
      field.rows = Math.max(2, field.value.split("\n").length);
    } else {
      field.size = Math.max(4, field.value.length);
    }
    field.addEventListener("blur", commit);
    (field as HTMLElement).addEventListener("keydown", (event) => {
      if (event.key === "Escape" || (event.key === "Enter" && !isBlock)) {
        event.preventDefault();
        commit();
      }
    });
    field.addEventListener("input", () => {
      if (field instanceof HTMLInputElement) {
        field.size = Math.max(4, field.value.length);
      }
    });
    output.hidden = true;
    dom.append(field);
    field.focus();
  };

  dom.addEventListener("mousedown", (event) => {
    if (!field) {
      event.preventDefault();
      edit();
    }
  });

  return {
    dom,
    update: (updated) => {
      if (updated.type !== node.type) {
        return false;
      }
      const isSame = updated.attrs.value === node.attrs.value;
      node = updated;
      if (!isSame && !field) {
        render();
      }
      return true;
    },
    selectNode: () => dom.classList.add("ProseMirror-selectednode"),
    deselectNode: () => dom.classList.remove("ProseMirror-selectednode"),
    stopEvent: (event) => isWithin(dom, event),
    ignoreMutation: () => true,
    destroy: () => {
      field?.removeEventListener("blur", commit);
    },
  };
};

/** A selection just after the math at `position`, where the cursor goes back once it is edited. */
function selectionAfter(view: EditorView, position: number): Selection {
  const after = position + (view.state.doc.nodeAt(position)?.nodeSize ?? 0);
  return Selection.near(view.state.doc.resolve(after));
}
