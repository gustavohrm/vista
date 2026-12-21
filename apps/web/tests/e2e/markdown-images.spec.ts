import { expect, test, type Page } from "./test";

/** A one-pixel PNG, as base64. */
const PIXEL_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/**
 * Opens a folder in the File System Access mode, which saving a pasted image needs: as in
 * search-journey.spec.ts, `showDirectoryPicker` hands back a folder in the origin private file
 * system, filled before Open Folder is clicked.
 */
async function openWritableFolder(page: Page) {
  await page.addInitScript(() => {
    const picker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("trip");
    Object.defineProperty(window, "showDirectoryPicker", { value: picker, configurable: true });
  });
  await page.goto("/app/");
  await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle("trip", { create: true });
    const writable = await (await folder.getFileHandle("plan.md", { create: true })).createWritable();
    await writable.write("Day one\n");
    await writable.close();
  });
  await page.getByRole("main").getByRole("button", { name: "Open Folder" }).click();
  await expect(page.getByRole("navigation", { name: "File Explorer" }).getByText("plan.md")).toBeVisible();
}

/** Reads a file of the folder, as it is on disk, as base64 so an image's bytes compare. */
function readFromDisk(page: Page, name: string, subfolder?: string) {
  return page.evaluate(
    async ([fileName, folderName]) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("trip");
      const folder = folderName ? await root.getDirectoryHandle(folderName) : root;
      const bytes = new Uint8Array(await (await (await folder.getFileHandle(fileName)).getFile()).arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    },
    [name, subfolder] as const,
  );
}

test.describe("an image pasted into a note", () => {
  test("is saved in assets beside the note at once, and the note's link to it waits for Save", async ({ page }) => {
    await openWritableFolder(page);
    await page.getByText("plan.md").click();
    const paragraph = page.locator(".markdown-editor .ProseMirror p");
    await expect(paragraph).toHaveText("Day one");
    await paragraph.click();
    await page.keyboard.press("End");

    await page.locator(".markdown-editor .ProseMirror").evaluate((editor, png) => {
      const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], "photo.png", { type: "image/png" }));
      editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, PIXEL_PNG);

    await expect(page.getByRole("navigation", { name: "File Explorer" }).getByText("assets")).toBeVisible();
    // The image shows from the file just saved, through an object URL.
    await expect(page.locator('.markdown-editor .ProseMirror img[src^="blob:"]')).toBeVisible();
    expect(await readFromDisk(page, "plan-1.png", "assets")).toBe(PIXEL_PNG);
    expect(atob(await readFromDisk(page, "plan.md"))).toBe("Day one\n");

    await expect(page.getByRole("tab", { name: /plan\.md \(unsaved\)/ })).toBeVisible();
    await page.keyboard.press("Control+s");
    await expect(page.getByRole("tab", { name: /plan\.md \(unsaved\)/ })).toBeHidden();
    expect(atob(await readFromDisk(page, "plan.md"))).toBe("Day one![](assets/plan-1.png)\n");
  });
});
