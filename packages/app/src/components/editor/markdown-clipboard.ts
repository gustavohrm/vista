import { Plugin, PluginKey } from "@milkdown/prose/state";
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
 * The rich view's handling of the clipboard and of files dropped on it: an image file pasted or
 * dropped is saved through `getAddImage` and inserted where it was pasted or dropped.
 *
 * @param getAddImage - Returns the editor's current `onAddImage`; without one, files paste as the browser would.
 */
export function clipboardPlugins(getAddImage: () => AddImage | undefined): MilkdownPlugin[] {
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
  return [images];
}
