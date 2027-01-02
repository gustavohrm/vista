import { parserCtx, serializerCtx } from "@milkdown/core";
import { Fragment, Slice, type Node, type Schema } from "@milkdown/prose/model";
import { Plugin, PluginKey, TextSelection } from "@milkdown/prose/state";
import { findWrapping } from "@milkdown/prose/transform";
import type { EditorView } from "@milkdown/prose/view";
import { $prose } from "@milkdown/utils";

import type { MilkdownPlugin } from "./markdown-blocks/milkdown-plugin";

/**
 * Saves an image file pasted or dropped into the note, returning the source to write for it, or
 * null when it isn't added, which the caller has already said why.
 */
export type AddImage = (file: File) => Promise<string | null>;

interface PendingImages {
  /** Where each image still being saved goes, by its id, kept in place as the note changes. */
  positions: Map<number, number>;
}

type PendingMeta = { add: number; at: number } | { remove: number };

const pendingImagesKey = new PluginKey<PendingImages>("vista-pending-images");

/**
 * The files a paste or drop carries, or none when it carries text beside them: a word processor
 * puts a picture of the copied text beside the text itself, and the text is what was copied.
 */
function imageFiles(data: DataTransfer | null): File[] {
  if (!data || data.files.length === 0 || data.getData("text/plain").trim() !== "") {
    return [];
  }
  return [...data.files];
}

let nextPendingId = 0;

/** Saves each file in turn through `addImage` and inserts the ones it adds at `at`, as it stood. */
async function addImages(view: EditorView, files: File[], at: number, addImage: AddImage): Promise<void> {
  const id = nextPendingId++;
  view.dispatch(view.state.tr.setMeta(pendingImagesKey, { add: id, at } satisfies PendingMeta));
  try {
    for (const file of files) {
      // oxlint-disable-next-line no-await-in-loop -- Each image takes the next free name, so they're saved one at a time.
      const src = await addImage(file);
      const image = view.state.schema.nodes.image;
      const position = pendingImagesKey.getState(view.state)?.positions.get(id);
      if (view.isDestroyed || src === null || !image || position === undefined) {
        continue;
      }
      const tr = view.state.tr.replaceRangeWith(position, position, image.create({ src, alt: "" }));
      view.dispatch(tr.setMeta(pendingImagesKey, { add: id, at: tr.mapping.map(position) } satisfies PendingMeta));
    }
  } finally {
    if (!view.isDestroyed) {
      view.dispatch(view.state.tr.setMeta(pendingImagesKey, { remove: id } satisfies PendingMeta));
    }
  }
}

/**
 * Whether a document read from pasted text holds any Markdown: more than paragraphs of unmarked
 * text, whose line breaks Milkdown reads as inline breaks.
 */
function hasMarkdown(doc: Node): boolean {
  let found = false;
  doc.descendants((node) => {
    if (node.isText) {
      found ||= node.marks.length > 0;
    } else if (node.type.name === "hardbreak") {
      found ||= node.attrs.isInline !== true;
    } else {
      found ||= node.type.name !== "paragraph";
    }
    return !found;
  });
  return found;
}

/** The fragment with every raw HTML node taken out, as pasted HTML that isn't the note's own must be. */
function withoutRawHtml(fragment: Fragment): Fragment {
  const kept: Node[] = [];
  fragment.forEach((node) => {
    if (node.type.name !== "html") {
      kept.push(node.isLeaf ? node : node.copy(withoutRawHtml(node.content)));
    }
  });
  return Fragment.from(kept);
}

/** A document holding the copied content, wrapped as the document's top level needs it, or null when it can't be. */
function copiedDocument(schema: Schema, content: Fragment): Node | null {
  const first = content.firstChild;
  if (!first) {
    return null;
  }
  let blocks = content;
  if (first.isInline) {
    const paragraph = schema.nodes.paragraph;
    blocks = paragraph ? Fragment.from(paragraph.create(null, content)) : content;
  }
  const top = schema.topNodeType;
  if (!top.validContent(blocks)) {
    // Content copied from inside a block, such as list items or table rows, takes the block around it.
    const block = blocks.firstChild!;
    const wrapping = findWrapping(top.create().resolve(0).blockRange()!, block.type);
    if (!wrapping) {
      return null;
    }
    blocks = wrapping.reduceRight((inner, { type, attrs }) => Fragment.from(type.create(attrs, inner)), blocks);
  }
  try {
    const doc = top.create(null, blocks);
    doc.check();
    return doc;
  } catch {
    return null;
  }
}

/**
 * The text a copy last put on the clipboard. A paste with this text is the note's own, whose HTML
 * is the editor's and keeps its raw HTML; any other HTML is the outside world's, and doesn't.
 */
let lastCopiedText: string | null = null;

const URL_PATTERN = /^(https?:\/\/|mailto:)\S+$/i;

/** Links the selected text to `pasted` when it is a URL, returning whether it did. */
function linkSelection(view: EditorView, pasted: string): boolean {
  const { selection, schema, tr } = view.state;
  const href = pasted.trim();
  const link = schema.marks.link;
  if (!link || selection.empty || !(selection instanceof TextSelection) || !URL_PATTERN.test(href)) {
    return false;
  }
  const { $from, $to, from, to } = selection;
  // Text that takes no link, such as a code block's, is replaced by the URL as any paste would.
  if (!$from.sameParent($to) || !tr.addMark(from, to, link.create({ href })).doc.rangeHasMark(from, to, link)) {
    return false;
  }
  view.dispatch(tr);
  return true;
}

/** How long after Ctrl+Shift+V its paste is taken as plain text, in milliseconds. */
const PLAIN_PASTE_WINDOW = 1_000;

/**
 * The rich view's handling of the clipboard and of files dropped on it. An image file pasted or
 * dropped is saved through `getAddImage` and inserted where it was pasted or dropped. Text pasted
 * is read as Markdown, HTML is converted into the note's blocks and marks without its raw HTML, a URL
 * pasted over selected text links it, and Ctrl+Shift+V pastes plain text. A copy puts the Markdown on the clipboard as text, beside the HTML.
 *
 * @param getAddImage - Returns the editor's current `onAddImage`; without one, files paste as the browser would.
 */
export function clipboardPlugins(getAddImage: () => AddImage | undefined): MilkdownPlugin[] {
  let plainPasteAt = Number.NEGATIVE_INFINITY;
  let isOwnPaste = false;
  const text = $prose(
    (ctx) =>
      new Plugin({
        props: {
          handleKeyDown: (_view, event) => {
            if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "v") {
              plainPasteAt = Date.now();
            }
            return false;
          },
          handleDOMEvents: {
            // Before the editor reads the clipboard, so its transforms below know whose it is.
            paste: (_view, event) => {
              isOwnPaste = lastCopiedText !== null && event.clipboardData?.getData("text/plain") === lastCopiedText;
              return false;
            },
            drop: (_view, event) => {
              isOwnPaste = lastCopiedText !== null && event.dataTransfer?.getData("text/plain") === lastCopiedText;
              return false;
            },
          },
          transformPasted: (slice) =>
            isOwnPaste ? slice : new Slice(withoutRawHtml(slice.content), slice.openStart, slice.openEnd),
          handlePaste: (view, event) => {
            const data = event.clipboardData;
            const pasted = data?.getData("text/plain") ?? "";
            const isPlain = Date.now() - plainPasteAt < PLAIN_PASTE_WINDOW;
            plainPasteAt = Number.NEGATIVE_INFINITY;
            if (isPlain || !data) {
              return false;
            }
            if (linkSelection(view, pasted)) {
              return true;
            }
            if (data.getData("text/html") !== "" || pasted.trim() === "") {
              return false;
            }
            if (view.state.selection.$from.parent.type.spec.code) {
              return false;
            }
            let doc: Node;
            try {
              doc = ctx.get(parserCtx)(pasted);
            } catch {
              return false;
            }
            if (!hasMarkdown(doc)) {
              return false;
            }
            view.dispatch(view.state.tr.replaceSelection(Slice.maxOpen(doc.content)).scrollIntoView());
            return true;
          },
          clipboardTextSerializer: (slice, view) => {
            const doc = copiedDocument(view.state.schema, slice.content);
            let copied: string;
            try {
              copied = doc ? ctx.get(serializerCtx)(doc).replace(/\n+$/, "") : "";
            } catch {
              copied = "";
            }
            if (copied === "") {
              copied = slice.content.textBetween(0, slice.content.size, "\n\n");
            }
            lastCopiedText = copied;
            return copied;
          },
        },
      }),
  );
  const images = $prose(
    () =>
      new Plugin<PendingImages>({
        key: pendingImagesKey,
        state: {
          init: () => ({ positions: new Map() }),
          apply: (tr, value) => {
            const meta = tr.getMeta(pendingImagesKey) as PendingMeta | undefined;
            if (!tr.docChanged && !meta) {
              return value;
            }
            const positions = new Map([...value.positions].map(([id, at]) => [id, tr.mapping.map(at)]));
            if (meta && "add" in meta) {
              positions.set(meta.add, meta.at);
            } else if (meta) {
              positions.delete(meta.remove);
            }
            return { positions };
          },
        },
        props: {
          handlePaste: (view, event) => {
            const addImage = getAddImage();
            const files = imageFiles(event.clipboardData);
            if (!addImage || files.length === 0) {
              return false;
            }
            const { from, to } = view.state.selection;
            if (from !== to) {
              view.dispatch(view.state.tr.deleteSelection());
            }
            void addImages(view, files, view.state.selection.from, addImage);
            return true;
          },
          handleDOMEvents: {
            // Handled here, not in `handleDrop`, which ProseMirror calls only once it has found
            // where the drop landed, and a file dropped from outside carries no slice to place.
            drop: (view, event) => {
              const addImage = getAddImage();
              const files = imageFiles(event.dataTransfer);
              if (!addImage || files.length === 0) {
                return false;
              }
              event.preventDefault();
              let at = view.state.selection.from;
              try {
                at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? at;
              } catch {
                // Where the drop landed can't be read, as without layout; the cursor's place is used.
              }
              void addImages(view, files, at, addImage);
              return true;
            },
          },
        },
      }),
  );
  return [text, images];
}
