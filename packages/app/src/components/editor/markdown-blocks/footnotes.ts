import type { Node } from "@milkdown/prose/model";
import { Plugin, PluginKey, TextSelection, type Command } from "@milkdown/prose/state";
import { Decoration, DecorationSet } from "@milkdown/prose/view";
import { $prose } from "@milkdown/utils";

import type { NodeViewFactory } from "./view-kit";

interface FootnoteSpec {
  footnoteNumber: number;
  footnoteText: string;
}

function isFootnoteSpec(spec: unknown): spec is FootnoteSpec {
  return typeof spec === "object" && spec !== null && "footnoteNumber" in spec;
}

/**
 * Numbers each footnote reference by the order its label first appears in, and gives it its
 * definition's text, as decorations its view reads.
 */
function numberFootnotes(doc: Node): DecorationSet {
  const texts = new Map<string, string>();
  doc.descendants((node) => {
    if (node.type.name === "footnote_definition") {
      texts.set(String(node.attrs.label), node.textContent);
      return false;
    }
    return true;
  });
  const numbers = new Map<string, number>();
  const decorations: Decoration[] = [];
  doc.descendants((node, position) => {
    if (node.type.name !== "footnote_reference") {
      return true;
    }
    const label = String(node.attrs.label);
    if (!numbers.has(label)) {
      numbers.set(label, numbers.size + 1);
    }
    const spec: FootnoteSpec = { footnoteNumber: numbers.get(label)!, footnoteText: texts.get(label) ?? "" };
    decorations.push(Decoration.node(position, position + node.nodeSize, {}, spec));
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

const footnoteKey = new PluginKey<DecorationSet>("vista-footnotes");

export const footnoteNumbers = $prose(
  () =>
    new Plugin<DecorationSet>({
      key: footnoteKey,
      state: {
        init: (_config, state) => numberFootnotes(state.doc),
        apply: (tr, numbers) => (tr.docChanged ? numberFootnotes(tr.doc) : numbers),
      },
      props: { decorations: (state) => footnoteKey.getState(state) },
    }),
);

/**
 * Draws a footnote reference as its number, with the footnote's text as a tooltip. Clicking it
 * scrolls to the definition.
 */
export const createFootnoteReferenceView: NodeViewFactory = (initialNode, view, _getPos, initialDecorations) => {
  let node = initialNode;
  const dom = document.createElement("sup");
  dom.className = "markdown-footnote-ref";
  dom.dataset.type = "footnote_reference";

  const render = (decorations: readonly Decoration[]) => {
    const spec = decorations.map((decoration) => decoration.spec as unknown).find(isFootnoteSpec);
    dom.dataset.label = String(node.attrs.label);
    dom.textContent = String(spec?.footnoteNumber ?? node.attrs.label);
    dom.title = spec?.footnoteText ?? "";
  };
  render(initialDecorations);

  dom.addEventListener("click", (event) => {
    event.preventDefault();
    const label = String(node.attrs.label);
    let position: number | null = null;
    view.state.doc.descendants((child, at) => {
      if (position === null && child.type.name === "footnote_definition" && child.attrs.label === label) {
        position = at;
      }
      return position === null;
    });
    const target = position === null ? null : view.nodeDOM(position);
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  });

  return {
    dom,
    update: (updated, decorations) => {
      if (updated.type !== node.type) {
        return false;
      }
      node = updated;
      render(decorations);
      return true;
    },
    ignoreMutation: () => true,
  };
};

/** The label one past the largest number a footnote is labelled with, so a new one never takes an old one's. */
function nextFreeLabel(doc: Node): string {
  let largest = 0;
  doc.descendants((node) => {
    if (node.type.name === "footnote_reference" || node.type.name === "footnote_definition") {
      const label = String(node.attrs.label);
      if (/^\d+$/.test(label)) {
        largest = Math.max(largest, Number(label));
      }
    }
    return true;
  });
  return String(largest + 1);
}

/**
 * Adds a footnote reference at the cursor and its definition at the end of the note, labelled with
 * the next free number, and puts the cursor in the definition. One change, so one Undo takes it back.
 */
export const insertFootnote: Command = (state, dispatch) => {
  const { footnote_reference: reference, footnote_definition: definition, paragraph } = state.schema.nodes;
  if (!reference || !definition || !paragraph) {
    return false;
  }
  const label = nextFreeLabel(state.doc);
  const referenceNode = reference.create({ label });
  const { $from } = state.selection;
  if (!$from.parent.inlineContent || !$from.parent.type.contentMatch.matchType(reference)) {
    return false;
  }
  if (dispatch) {
    const tr = state.tr.replaceSelectionWith(referenceNode, false);
    const end = tr.doc.content.size;
    tr.insert(end, definition.create({ label }, paragraph.create()));
    // Inside the definition's paragraph: past the definition's and the paragraph's opening tokens.
    tr.setSelection(TextSelection.create(tr.doc, end + 2));
    dispatch(tr.scrollIntoView());
  }
  return true;
};
