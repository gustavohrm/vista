import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "./test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureVaultPath = path.join(__dirname, "fixtures", "sample-vault");

/** Uses the fallback folder picker, which Playwright can drive; see workspace-crud-fallback.spec.ts. */
test.describe("editor settings and go-to", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "showDirectoryPicker", { value: undefined, configurable: true });
    });
  });

  async function openFixtureVault(page: Page) {
    const fileChooserPromise = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Open Folder" }).first().click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(fixtureVaultPath);
    await expect(page.getByText("notes.md")).toBeVisible();
  }

  async function openNotesRaw(page: Page) {
    await page.getByText("notes.md").click();
    await page.getByRole("button", { name: "Raw" }).click();
    await expect(page.getByRole("textbox", { name: "Raw text content of notes.md" })).toBeVisible();
  }

  test("keeps an editor setting after a reload", async ({ page }) => {
    await page.goto("/app/");
    await openFixtureVault(page);
    await openNotesRaw(page);
    await expect(page.locator(".cm-lineNumbers")).toBeVisible();

    await page.keyboard.press("Control+Comma");
    const settings = page.getByRole("region", { name: "Settings" });
    await settings.getByRole("button", { name: "Editor" }).click();
    await settings.getByRole("switch", { name: "Line numbers" }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".cm-lineNumbers")).toHaveCount(0);

    await page.reload();
    await openFixtureVault(page);
    await openNotesRaw(page);

    await expect(page.locator(".cm-lineNumbers")).toHaveCount(0);
    await page.keyboard.press("Control+Comma");
    await settings.getByRole("button", { name: "Editor" }).click();
    await expect(settings.getByRole("switch", { name: "Line numbers" })).not.toBeChecked();
  });

  test("runs a command from the picker in the editor it was opened from", async ({ page }) => {
    await page.goto("/app/");
    await openFixtureVault(page);
    await openNotesRaw(page);
    const editor = page.getByRole("textbox", { name: "Raw text content of notes.md" });
    const original = await editor.innerText();
    await editor.click();
    await page.keyboard.type("typed by the test");
    await expect(editor).toContainText("typed by the test");

    await page.keyboard.press("Control+Shift+p");
    await page.getByRole("combobox", { name: "Run a command" }).pressSequentially("undo");
    await expect(page.getByRole("option", { name: /^Edit: Undo/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");

    await expect(page.getByRole("dialog", { name: "Commands" })).toHaveCount(0);
    await expect(editor).toBeFocused();
    await expect.poll(() => editor.innerText()).toBe(original);
  });

  test("opens a file at a line and column from the go-to picker", async ({ page }) => {
    await page.goto("/app/");
    await openFixtureVault(page);

    await page.keyboard.press("Control+p");
    await page.getByRole("combobox", { name: "Go to file, or :line:column" }).fill("notes:3:9");
    await page.keyboard.press("Enter");

    await expect(page.getByRole("textbox", { name: "Raw text content of notes.md" })).toBeFocused();
    await expect(page.getByRole("contentinfo", { name: "Status Bar" })).toContainText("Ln 3, Col 9");
  });

  test("fills a checked task's box with the theme's primary colour", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("vista-theme", "forest-dark"));
    await page.goto("/app/");
    await openFixtureVault(page);
    await openNotesRaw(page);
    await page.getByRole("textbox", { name: "Raw text content of notes.md" }).click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\n\n- [x] Done\n- [ ] Open");
    await page.getByRole("button", { name: "Rich text" }).click();

    // The package draws the fill as an `oklab()` mix, so both sides are painted to compare them.
    const painted = (css: string) =>
      page.evaluate((value) => {
        const context = document.createElement("canvas").getContext("2d");
        if (!context) {
          throw new Error("No 2D canvas");
        }
        context.fillStyle = value;
        context.fillRect(0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data);
      }, css);
    const boxes = page.locator(".markdown-editor .task-list-item-control > .checkbox");
    await expect(boxes.first()).toBeChecked();
    await expect(boxes.last()).not.toBeChecked();
    const primary = await painted(
      await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-primary")),
    );
    const fill = async (index: number) =>
      painted(await boxes.nth(index).evaluate((box) => getComputedStyle(box).backgroundColor));
    expect(await fill(0)).toEqual(primary);
    expect(await fill(1)).not.toEqual(primary);
  });
});
