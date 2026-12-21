import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "./test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureVaultPath = path.join(__dirname, "fixtures", "sample-vault");

/** Uses the fallback folder picker, which Playwright can drive; see workspace-crud-fallback.spec.ts. */
test.describe("rich text menus", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "showDirectoryPicker", { value: undefined, configurable: true });
    });
    await page.goto("/app/");
    const fileChooserPromise = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Open Folder" }).first().click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(fixtureVaultPath);
    await page.getByText("notes.md").click();
    await expect(page.locator(".markdown-editor .ProseMirror h1")).toHaveText("Sample notes");
  });

  async function rawText(page: Page) {
    // The editor reports a change a moment after it, so the tab turns unsaved before the raw view can show it.
    await expect(page.getByRole("tab", { name: /notes\.md \(unsaved\)/ })).toBeVisible();
    await page.getByRole("button", { name: "Raw" }).click();
    return page.getByRole("textbox", { name: "Raw text content of notes.md" }).innerText();
  }

  test("inserts a block from the menu typing / opens", async ({ page }) => {
    await page.locator(".markdown-editor .ProseMirror p").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/quo");

    const menu = page.getByRole("listbox", { name: "Insert Block" });
    await expect(menu.getByRole("option")).toHaveText([/^Quote/]);
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await page.keyboard.type("Quoted");

    await expect(page.locator(".markdown-editor .ProseMirror blockquote")).toHaveText("Quoted");
    expect(await rawText(page)).toContain("> Quoted");
  });

  test("moves a block by dragging its handle", async ({ page }) => {
    const heading = page.locator(".markdown-editor .ProseMirror h1");
    const paragraph = page.locator(".markdown-editor .ProseMirror p");
    await paragraph.hover();
    const handle = page.getByRole("button", { name: "Block Options" });
    await expect(handle).toBeVisible();

    const from = await handle.boundingBox();
    const target = await heading.boundingBox();
    if (!from || !target) {
      throw new Error("No box for the handle or the heading");
    }
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, target.y, { steps: 8 });
    await page.mouse.up();

    await expect(page.locator(".markdown-editor .ProseMirror > *").first()).toHaveText(
      "Fixture content used by the fallback-mode workspace e2e tests.",
    );
    expect(await rawText(page)).toMatch(/^Fixture content[^\n]*\n+# Sample notes/);
  });
});
