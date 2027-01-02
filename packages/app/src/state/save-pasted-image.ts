import { joinWorkspacePath } from "../domain/path-validation";
import { WorkspaceError, type WorkspaceCapability, type WorkspaceFolder } from "../ports";

/** The image types a note takes when pasted or dropped, by MIME type, with the extension each is saved under. */
const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

/** The extensions a file whose type the browser doesn't give is taken by. */
const KNOWN_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg"]);

/** The folder beside a note that pasted images go in. */
const ASSETS_FOLDER = "assets";

/** How many names are tried before giving up, so a folder that answers oddly can't loop forever. */
const MAX_NAME_ATTEMPTS = 10_000;

/**
 * Characters kept out of a saved image's name, each written as `-`: a `#` or `?` would end the path
 * when the source is read, a `%` would start an escape, the brackets and `\` mean something in a
 * Markdown source, and control characters have no place in a name.
 */
// oxlint-disable-next-line no-control-regex -- control characters are what the pattern removes
const UNSAFE_NAME_CHARACTERS = /[#?%<>[\]()\\\u0000-\u001f\u007f]/g;

export type SavePastedImageResult =
  /** Saved at `path`, relative to the folder, and written in the note as `src`, relative to the note. */
  | { kind: "saved"; path: string; src: string }
  /** Not a PNG, JPEG, GIF, WebP, or SVG image. */
  | { kind: "not-image" }
  /** Larger than the limit. */
  | { kind: "too-large" }
  | { kind: "read-only" }
  /** The note's folder was opened in the web's fallback mode, which can't create files. */
  | { kind: "fallback" }
  /** The note has no file on disk to save beside, as when it was deleted while open. */
  | { kind: "not-on-disk" };

export interface SavePastedImageOptions {
  /** The note's folder, or null when it is no longer open. */
  folder: WorkspaceFolder | null;
  /** The note's path, relative to the folder. */
  notePath: string;
  /** Whether the note's file is on disk. */
  isOnDisk: boolean;
  isReadOnly: boolean;
  /** The image pasted or dropped. */
  file: Blob & { name: string };
  /** The largest image saved, in bytes, as **Largest file to open** sets it. */
  maxBytes: number;
}

/**
 * Saves an image pasted or dropped into a note in the `assets` folder beside it, created when
 * missing, as `{note name}-{n}.{extension}` with the lowest `n` free. The image is written at once;
 * the note's own change is the caller's, and waits for Save.
 *
 * @param workspace - The host's file access.
 * @param options - The note and the image.
 * @returns Where the image was saved, or why it wasn't, before anything is written.
 * @throws If the folder or the file can't be created or written.
 */
export async function savePastedImage(
  workspace: WorkspaceCapability,
  options: SavePastedImageOptions,
): Promise<SavePastedImageResult> {
  const { folder, notePath, isOnDisk, isReadOnly, file, maxBytes } = options;
  if (!folder || !isOnDisk) {
    return { kind: "not-on-disk" };
  }
  if (folder.accessMode === "fallback") {
    return { kind: "fallback" };
  }
  if (isReadOnly) {
    return { kind: "read-only" };
  }
  const extension = imageExtension(file);
  if (!extension) {
    return { kind: "not-image" };
  }
  // Read no more than one byte past the limit, so an image over it is refused without holding it all.
  const bytes = new Uint8Array(await file.slice(0, maxBytes + 1).arrayBuffer());
  if (bytes.length > maxBytes) {
    return { kind: "too-large" };
  }

  const noteFolder = notePath.includes("/") ? notePath.slice(0, notePath.lastIndexOf("/")) : "";
  const assets = joinWorkspacePath(noteFolder, ASSETS_FOLDER);
  try {
    await workspace.createDirectory(folder, assets);
  } catch (err) {
    if (!(err instanceof WorkspaceError && err.kind === "already-exists")) {
      throw err;
    }
  }
  const stem = noteStem(notePath);
  for (let n = 1; n <= MAX_NAME_ATTEMPTS; n += 1) {
    const name = `${stem}-${n}.${extension}`;
    const path = joinWorkspacePath(assets, name);
    // One name at a time, each after the last is found taken, for the lowest number free.
    // oxlint-disable-next-line no-await-in-loop -- each name is tried only once the one before it is taken
    if ((await workspace.stat(folder, path)) !== null) {
      continue;
    }
    try {
      // oxlint-disable-next-line no-await-in-loop -- as above
      await workspace.createFile(folder, path);
    } catch (err) {
      // Another program took the name between the check and the create.
      if (err instanceof WorkspaceError && err.kind === "already-exists") {
        continue;
      }
      throw err;
    }
    // oxlint-disable-next-line no-await-in-loop -- the loop ends here
    await workspace.writeFile(folder, path, bytes);
    return { kind: "saved", path, src: `${ASSETS_FOLDER}/${name}` };
  }
  throw new WorkspaceError("already-exists", `No free name for a pasted image in "${assets}".`);
}

/** The extension an image is saved under, by its type, or by its name when the type isn't given. */
function imageExtension(file: { name: string; type: string }): string | null {
  if (file.type !== "") {
    return IMAGE_EXTENSIONS[file.type.toLowerCase()] ?? null;
  }
  const dot = file.name.lastIndexOf(".");
  const extension = dot === -1 ? "" : file.name.slice(dot + 1).toLowerCase();
  return KNOWN_EXTENSIONS.has(extension) ? extension : null;
}

/** The note's name without its extension, with the characters a source would misread replaced. */
function noteStem(notePath: string): string {
  const name = notePath.slice(notePath.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const stem = (dot > 0 ? name.slice(0, dot) : name).replace(UNSAFE_NAME_CHARACTERS, "-");
  return stem === "" ? "image" : stem;
}
