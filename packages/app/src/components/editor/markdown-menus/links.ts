import type { EditorState } from "@milkdown/prose/state";
import type { EditorView } from "@milkdown/prose/view";

/** A link in the note: the range of its text and where it points. */
export interface LinkRange {
  from: number;
  to: number;
  href: string;
  text: string;
}

/**
 * Finds the link at a position: the run of text around it that carries the same link.
 *
 * @param state - The editor's state.
 * @param pos - A position, such as the cursor's.
 * @returns The link, or null when the position is in none.
 */
export function linkAt(state: EditorState, pos: number): LinkRange | null {
  const type = state.schema.marks.link;
  if (!type) {
    return null;
  }
  const $pos = state.doc.resolve(pos);
  const parent = $pos.parent;
  if (!parent.inlineContent) {
    return null;
  }
  const start = $pos.start();
  const children: { from: number; to: number; href: string | null }[] = [];
  parent.forEach((child, offset) => {
    const mark = type.isInSet(child.marks);
    children.push({
      from: start + offset,
      to: start + offset + child.nodeSize,
      href: mark ? String(mark.attrs.href) : null,
    });
  });
  // The child the position is in, or the one it ends, so a cursor at a link's end is in it.
  const at = children.findIndex(
    (child) => child.href !== null && child.from <= pos && pos <= child.to && child.from < pos,
  );
  const index = at === -1 ? children.findIndex((child) => child.href !== null && child.from === pos) : at;
  const found = children[index];
  if (!found || found.href === null) {
    return null;
  }
  let first = index;
  let last = index;
  while (children[first - 1]?.href === found.href) {
    first -= 1;
  }
  while (children[last + 1]?.href === found.href) {
    last += 1;
  }
  const from = children[first]!.from;
  const to = children[last]!.to;
  return { from, to, href: found.href, text: state.doc.textBetween(from, to) };
}

/**
 * Writes a link: the text from `from` to `to` becomes `text`, linked to `href`, keeping the other
 * formatting at its start. An empty text takes the destination as its text.
 *
 * @param view - The editor.
 * @param link - The range to replace, and the link's text and destination.
 */
export function writeLink(view: EditorView, link: LinkRange): void {
  const { state } = view;
  const type = state.schema.marks.link;
  const href = link.href.trim();
  if (!type || href === "") {
    return;
  }
  const text = link.text === "" ? href : link.text;
  const marks = state.doc.resolve(link.from).marksAcross(state.doc.resolve(link.to)) ?? state.storedMarks ?? [];
  const linked = type.create({ href });
  const node = state.schema.text(text, linked.addToSet(type.removeFromSet(marks)));
  const tr = state.tr.replaceWith(link.from, link.to, node);
  view.dispatch(tr.scrollIntoView());
}

/**
 * Removes a link, keeping its text.
 *
 * @param view - The editor.
 * @param link - The link.
 */
export function removeLink(view: EditorView, link: LinkRange): void {
  const type = view.state.schema.marks.link;
  if (type) {
    view.dispatch(view.state.tr.removeMark(link.from, link.to, type));
  }
}
