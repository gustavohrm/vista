import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "./test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureVaultPath = path.join(__dirname, "fixtures", "search-vault");

/** Opens the search fixture through the fallback folder picker, then searches it for `query`. */
async function search(page: Page, query: string) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto("/app/");
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("main").getByRole("button", { name: "Open Folder" }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(fixtureVaultPath);
  await page.keyboard.press("Control+Shift+F");
  await page.keyboard.type(query);
}

test.describe("Search results", () => {
  // A long line keeps about 24 characters of whole words before its match, more than the column fits.
  for (const [where, query] of [
    ["far into a line", "zinnia"],
    ["at the start of a long line", "sunflower"],
    ["after a field's label", "marigold"],
  ] as const) {
    test(`shows the whole match ${where}`, async ({ page }) => {
      await search(page, query);
      const mark = page.getByRole("treeitem").locator("mark");
      await expect(mark).toHaveCount(1);
      const row = page.getByRole("treeitem").filter({ has: page.locator("mark") });
      await expect
        .poll(async () => {
          const [rowBox, markBox] = await Promise.all([row.boundingBox(), mark.boundingBox()]);
          return rowBox && markBox
            ? markBox.width > 0 && markBox.x >= rowBox.x && markBox.x + markBox.width <= rowBox.x + rowBox.width
            : null;
        })
        .toBe(true);
    });
  }

  test("keeps the whole match in view beside the X a hovered row shows", async ({ page }) => {
    await search(page, "zinnia");
    const row = page.getByRole("treeitem").filter({ has: page.locator("mark") });
    const mark = row.locator("mark");
    // The answer for a word typed halfway, such as `zinn`, shows the same row, and the whole word's, a new
    // query, brings back a row dismissed before it.
    await expect(mark).toHaveCount(1);
    await expect(mark).toHaveText("zinnia");
    await row.hover();
    const dismiss = row.getByLabel("Dismiss");
    await expect(dismiss).toBeVisible();
    await expect
      .poll(async () => {
        const [markBox, dismissBox] = await Promise.all([mark.boundingBox(), dismiss.boundingBox()]);
        return markBox && dismissBox ? markBox.width > 0 && markBox.x + markBox.width <= dismissBox.x : null;
      })
      .toBe(true);

    await dismiss.click();
    await expect(page.getByRole("treeitem")).toHaveCount(0);
  });

  for (const [where, query, start] of [
    ["in a line", "Sunflower.*", /^Sunflower opens this line/],
    ["after a field's label", "A title long.*", /^A title long enough/],
  ] as const) {
    test(`cuts a match wider than the column with an ellipsis inside the row, ${where}`, async ({ page }) => {
      await search(page, query);
      await page.getByRole("button", { name: "Use regular expression" }).click();
      const mark = page.getByRole("treeitem").locator("mark");
      // Answers for the queries typed on the way, such as `A`, can still show many marks, and a
      // locator matching several fails `toHaveText` at once rather than waiting.
      await expect(mark).toHaveCount(1);
      await expect(mark).toHaveText(start);
      const row = page.getByRole("treeitem").filter({ has: page.locator("mark") });
      await expect
        .poll(async () => {
          const [rowBox, markBox] = await Promise.all([row.boundingBox(), mark.boundingBox()]);
          return rowBox && markBox
            ? markBox.x >= rowBox.x && markBox.x + markBox.width <= rowBox.x + rowBox.width
            : null;
        })
        .toBe(true);
    });
  }

  test("keeps a file's nearest folder in view when its path doesn't fit", async ({ page }) => {
    await search(page, "quince");
    const row = page.getByRole("treeitem", { level: 1 }).filter({ hasText: "quince.txt" });
    // The folders' text, which a cut from its start moves left of the row while its end stays in view.
    const location = row.locator("[dir=ltr]");
    await expect(location).toHaveText(/another-long-folder-name \/ drafts$/);
    const name = row.getByText("quince.txt", { exact: true });
    // Measured to the fraction, since a fraction of a pixel too narrow already shows the ellipsis.
    const isNameWhole = () =>
      name.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().width <= element.getBoundingClientRect().width;
      });
    await expect.poll(isNameWhole).toBe(true);
    await expect
      .poll(async () => {
        const [rowBox, box] = await Promise.all([row.boundingBox(), location.boundingBox()]);
        return rowBox && box ? box.x < rowBox.x && box.x + box.width <= rowBox.x + rowBox.width : null;
      })
      .toBe(true);
  });

  test("keeps the results in place while the Filters panel shows over them", async ({ page }) => {
    await search(page, "quince");
    const row = page.getByRole("treeitem", { level: 1 }).filter({ hasText: "quince.txt" });
    await expect(row).toBeVisible();
    const before = await row.boundingBox();
    await page.getByRole("button", { name: "Filters" }).click();
    await expect(page.getByRole("checkbox", { name: "Markdown" })).toBeVisible();
    expect((await row.boundingBox())?.y).toBe(before?.y);
  });

  test("keeps a folder's own name in view in the Filters panel", async ({ page }) => {
    await search(page, "quince");
    await page.getByRole("button", { name: "Filters" }).click();
    const option = page.locator("label").filter({ has: page.getByRole("checkbox", { name: /\/ drafts$/ }) });
    const path = option.locator("[dir=ltr]");
    await expect(path).toHaveText(/another-long-folder-name \/ drafts$/);
    await expect
      .poll(async () => {
        const [optionBox, box] = await Promise.all([option.boundingBox(), path.boundingBox()]);
        return optionBox && box ? box.x < optionBox.x && box.x + box.width <= optionBox.x + optionBox.width : null;
      })
      .toBe(true);
  });

  test("keeps Read-only in view after a name too long for the row", async ({ page }) => {
    await search(page, "medlar");
    const row = page.getByRole("treeitem", { level: 1 }).filter({ hasText: "medlar.txt" });
    const note = row.getByText("Read-only", { exact: true });
    await expect(note).toBeVisible();
    await expect
      .poll(async () => {
        const [rowBox, box] = await Promise.all([row.boundingBox(), note.boundingBox()]);
        return rowBox && box ? box.x + box.width <= rowBox.x + rowBox.width : null;
      })
      .toBe(true);
  });
});
