import { describe, expect, it } from "vitest";

import type { WorkspaceFolder } from "../ports";
import { createMemoryWorkspace } from "../test-support/memory-workspace";
import { savePastedImage } from "./save-pasted-image";

const FOLDER: WorkspaceFolder = { id: "workspace-1", name: "My Notes", rootPath: "/notes" };
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const MAX_BYTES = 1024;

function image(name = "image.png", type = "image/png", bytes: Uint8Array<ArrayBuffer> = PNG_BYTES): File {
  return new File([bytes], name, { type });
}

function save(
  workspace: ReturnType<typeof createMemoryWorkspace>,
  options: Partial<Parameters<typeof savePastedImage>[1]> = {},
) {
  return savePastedImage(workspace, {
    folder: FOLDER,
    notePath: "plans/Trip.md",
    isOnDisk: true,
    isReadOnly: false,
    file: image(),
    maxBytes: MAX_BYTES,
    ...options,
  });
}

async function storedBytes(workspace: ReturnType<typeof createMemoryWorkspace>, path: string): Promise<number[]> {
  return [...(await workspace.readFile(FOLDER, path)).bytes];
}

describe("savePastedImage", () => {
  it("saves the image in assets beside the note, creating the folder, and gives its source", async () => {
    const workspace = createMemoryWorkspace({ "plans/Trip.md": "# Trip" });

    const result = await save(workspace);

    expect(result).toEqual({ kind: "saved", path: "plans/assets/Trip-1.png", src: "assets/Trip-1.png" });
    expect(workspace.createDirectory).toHaveBeenCalledWith(FOLDER, "plans/assets");
    expect(await storedBytes(workspace, "plans/assets/Trip-1.png")).toEqual([...PNG_BYTES]);
  });

  it("takes the lowest number free, in an assets folder that already exists", async () => {
    const workspace = createMemoryWorkspace({
      "Trip.md": "# Trip",
      "assets/Trip-1.png": "taken",
      "assets/Trip-3.png": "taken",
    });

    const result = await save(workspace, { notePath: "Trip.md" });

    expect(result).toEqual({ kind: "saved", path: "assets/Trip-2.png", src: "assets/Trip-2.png" });
    expect(workspace.textOf("assets/Trip-1.png")).toBe("taken");
  });

  it("names the file by its type when it has no extension of its own", async () => {
    const workspace = createMemoryWorkspace({ "Trip.md": "" });

    const result = await save(workspace, { notePath: "Trip.md", file: image("", "image/jpeg") });

    expect(result).toMatchObject({ kind: "saved", path: "assets/Trip-1.jpg" });
  });

  it("keeps characters out of the name that a Markdown source would read as something else", async () => {
    const workspace = createMemoryWorkspace({ "Plan #2 (draft?).md": "" });

    const result = await save(workspace, { notePath: "Plan #2 (draft?).md" });

    expect(result).toMatchObject({ kind: "saved", path: "assets/Plan -2 -draft---1.png" });
  });

  it.each([
    ["a PDF", image("report.pdf", "application/pdf")],
    ["a BMP image", image("scan.bmp", "image/bmp")],
    ["a file named as a PNG but typed as something else", image("trick.png", "text/html")],
  ])("refuses %s, writing nothing", async (_name, file) => {
    const workspace = createMemoryWorkspace({ "Trip.md": "" });

    expect(await save(workspace, { notePath: "Trip.md", file })).toEqual({ kind: "not-image" });
    expect(workspace.createFile).not.toHaveBeenCalled();
    expect(workspace.createDirectory).not.toHaveBeenCalled();
  });

  it("takes an image of exactly the limit and refuses one a byte over it", async () => {
    const workspace = createMemoryWorkspace({ "Trip.md": "" });

    const atLimit = await save(workspace, {
      notePath: "Trip.md",
      file: image("a.png", "image/png", new Uint8Array(MAX_BYTES)),
    });
    const overLimit = await save(workspace, {
      notePath: "Trip.md",
      file: image("b.png", "image/png", new Uint8Array(MAX_BYTES + 1)),
    });

    expect(atLimit).toMatchObject({ kind: "saved" });
    expect(overLimit).toEqual({ kind: "too-large" });
    expect(workspace.createFile).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a read-only note", { isReadOnly: true }, "read-only"],
    [
      "a note in a folder opened in fallback mode",
      { folder: { ...FOLDER, accessMode: "fallback" as const } },
      "fallback",
    ],
    ["a note that isn't on disk", { isOnDisk: false }, "not-on-disk"],
    ["a note with no folder", { folder: null }, "not-on-disk"],
  ])("refuses an image for %s, writing nothing", async (_name, options, kind) => {
    const workspace = createMemoryWorkspace({ "plans/Trip.md": "" });

    expect(await save(workspace, options)).toEqual({ kind });
    expect(workspace.createFile).not.toHaveBeenCalled();
    expect(workspace.writeFile).not.toHaveBeenCalled();
  });
});
