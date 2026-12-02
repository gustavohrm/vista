import { expect, test, type Page } from "./test";

/** The files the folder starts with, by name. */
const FILES: Record<string, string> = {
  "orchard.md": "# Orchard\n\nThe first row is apple.\nThe second row is plum, and so is the third.\n",
  "pantry.txt": "Jam: plum\nBread: rye\n",
  "garden.txt": "Nothing here.\n",
};

/**
 * Opens a folder in the File System Access mode, which Replace All needs. Automation can't drive the
 * native folder picker, so `showDirectoryPicker` hands back a folder in the origin private file system
 * instead: a real, writable directory handle, filled with `FILES` before Open Folder is clicked. Filled
 * inside the picker, those writes spent part of the 5 s the explorer check allows for opening the folder,
 * and under load the two together ran past it (issue #127).
 */
async function openWritableFolder(page: Page) {
  await page.addInitScript(() => {
    const picker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("vault");
    Object.defineProperty(window, "showDirectoryPicker", { value: picker, configurable: true });
  });
  await page.goto("/app/");
  await page.evaluate(async (files) => {
    const vault = await (await navigator.storage.getDirectory()).getDirectoryHandle("vault", { create: true });
    await Promise.all(
      Object.entries(files).map(async ([name, text]) => {
        const writable = await (await vault.getFileHandle(name, { create: true })).createWritable();
        await writable.write(text);
        await writable.close();
      }),
    );
  }, FILES);
  await page.getByRole("main").getByRole("button", { name: "Open Folder" }).click();
  await expect(page.getByRole("navigation", { name: "File Explorer" }).getByText("orchard.md")).toBeVisible();
}

/** Reads a file of the folder `openWritableFolder` opened, as it is on disk. */
function readFromDisk(page: Page, name: string) {
  return page.evaluate(async (fileName) => {
    const vault = await (await navigator.storage.getDirectory()).getDirectoryHandle("vault");
    return (await (await vault.getFileHandle(fileName)).getFile()).text();
  }, name);
}

test.describe("Search, from a query to the files", () => {
  test("opens a match at its line", async ({ page }) => {
    await openWritableFolder(page);
    await page.keyboard.press("Control+Shift+F");
    await page.keyboard.type("third");

    // A row for a shorter query typed on the way, such as `thir`, may show first, so wait for the final query's row.
    const match = page.getByRole("treeitem").filter({ has: page.locator("mark", { hasText: /^third$/ }) });
    await expect(match).toHaveCount(1);
    await match.click();

    // The match opens in the raw view with the match selected.
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("third");
  });

  test("replaces every match in two files and leaves the others", async ({ page }) => {
    await openWritableFolder(page);
    await page.keyboard.press("Control+Shift+F");
    await page.keyboard.type("plum");
    await expect(page.getByRole("treeitem").locator("mark")).toHaveCount(2);

    await page.getByRole("button", { name: "Show replace" }).click();
    await page.getByRole("textbox", { name: "Replace with" }).fill("pear");
    await page.getByRole("button", { name: "Replace All" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Replace All" }).click();

    await expect(
      page.getByRole("region", { name: "Notifications" }).getByText("Replaced 2 matches in 2 files."),
    ).toBeVisible();
    expect(await readFromDisk(page, "orchard.md")).toBe(FILES["orchard.md"]!.replace("plum", "pear"));
    expect(await readFromDisk(page, "pantry.txt")).toBe("Jam: pear\nBread: rye\n");
    expect(await readFromDisk(page, "garden.txt")).toBe(FILES["garden.txt"]);
  });
});
