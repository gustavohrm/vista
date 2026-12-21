import path from "node:path";
import { fileURLToPath } from "node:url";

import type { CDPSession, Locator } from "@playwright/test";

import { expect, test, type Page } from "./test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureVaultPath = path.join(__dirname, "fixtures", "sample-vault");

/** Opens the sample folder through the fallback folder picker, then people.csv in its table. */
async function openTable(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: undefined, configurable: true });
  });
  await page.goto("/app/");
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("main").getByRole("button", { name: "Open Folder" }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(fixtureVaultPath);
  await page.keyboard.press("Control+p");
  await page.keyboard.type("people.csv");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("columnheader", { name: "Name" })).toBeVisible();
}

/** The first column's values, top to bottom, as the grid shows them. */
function firstColumn(page: Page) {
  return page
    .getByRole("grid")
    .locator("[role=row][data-row]")
    .evaluateAll((rows) =>
      rows
        .toSorted((a, b) => Number(a.getAttribute("aria-rowindex")) - Number(b.getAttribute("aria-rowindex")))
        .map((row) => row.querySelector("[aria-colindex='2']")?.textContent ?? ""),
    );
}

test.describe("CSV table", () => {
  test("lines the table up with the first tab", async ({ page }) => {
    await openTable(page);
    const tab = page.getByRole("tab", { name: "people.csv" });
    const table = page.getByRole("grid");
    // Polled, since the shell slides into place as the folder opens.
    await expect
      .poll(async () => {
        const [tabBox, tableBox] = await Promise.all([tab.boundingBox(), table.boundingBox()]);
        return tabBox && tableBox ? Math.round(tableBox.x - tabBox.x) : null;
      })
      .toBe(0);
  });

  test("drags a row by its number to a new place", async ({ page }) => {
    await openTable(page);
    const handle = await page.getByRole("button", { name: "Move row 1" }).boundingBox();
    const last = await page.getByRole("button", { name: "Move row 3" }).boundingBox();
    expect(handle && last).toBeTruthy();

    await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle!.x + handle!.width / 2, last!.y + last!.height / 2 + 4, { steps: 8 });
    await expect(page.locator("[data-row-dragging]")).toBeVisible();
    await page.mouse.up();

    await expect.poll(() => firstColumn(page)).toEqual(["Grace", "Linus", "Ada"]);
    await expect(page.locator("[data-row-dragging]")).toHaveCount(0);
  });

  test("puts the row back when Escape is pressed during a drag", async ({ page }) => {
    await openTable(page);
    const handle = await page.getByRole("button", { name: "Move row 1" }).boundingBox();
    await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height * 2, { steps: 8 });
    await page.keyboard.press("Escape");
    await page.mouse.up();

    await expect(page.locator("[data-row-dragging]")).toHaveCount(0);
    expect(await firstColumn(page)).toEqual(["Ada", "Grace", "Linus"]);
  });

  test("sorts a column from its menu, as one edit that undo takes back", async ({ page }) => {
    await openTable(page);
    await page.getByRole("columnheader", { name: "Role" }).hover();
    await page.getByRole("button", { name: "Actions for Role" }).click();
    await page.getByRole("menuitem", { name: "Sort A to Z" }).click();

    await expect.poll(() => firstColumn(page)).toEqual(["Grace", "Ada", "Linus"]);
    await page.keyboard.press("Control+z");
    await expect.poll(() => firstColumn(page)).toEqual(["Ada", "Grace", "Linus"]);
  });

  test("filters rows in the view and says how many show", async ({ page }) => {
    await openTable(page);
    await page.getByRole("columnheader", { name: "Name" }).hover();
    await page.getByRole("button", { name: "Actions for Name" }).click();
    await page.getByRole("menuitem", { name: "Filter…" }).click();
    const panel = page.getByRole("dialog", { name: "Filter Name" });
    await panel.getByRole("checkbox", { name: "Grace" }).uncheck();
    await panel.getByRole("searchbox", { name: "Contains" }).fill("a");
    await page.keyboard.press("Escape");

    await expect.poll(() => firstColumn(page)).toEqual(["Ada"]);
    await expect(page.getByRole("contentinfo", { name: "Status Bar" })).toContainText("1 of 3 rows");
    await expect(page.getByRole("columnheader", { name: "Name" }).getByRole("img", { name: "Filtered" })).toBeVisible();

    await page.getByRole("columnheader", { name: "Name" }).hover();
    await page.getByRole("button", { name: "Actions for Name" }).click();
    await page.getByRole("menuitem", { name: "Clear Filter" }).click();
    await expect.poll(() => firstColumn(page)).toEqual(["Ada", "Grace", "Linus"]);
    await expect(page.getByRole("contentinfo", { name: "Status Bar" })).not.toContainText("of 3 rows");
  });

  test("drags a column by its grip past the next one, and Escape puts it back", async ({ page }) => {
    await openTable(page);
    const name = page.getByRole("columnheader", { name: "Name" });
    const role = await page.getByRole("columnheader", { name: "Role" }).boundingBox();
    await name.hover();
    const grip = await page.getByRole("button", { name: "Move Name" }).boundingBox();
    expect(grip && role).toBeTruthy();
    const y = grip!.y + grip!.height / 2;

    await page.mouse.move(grip!.x + grip!.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(role!.x + role!.width / 2 + 8, y, { steps: 8 });
    await expect(page.locator("[data-column-dragging]").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(page.locator("[data-column-dragging]")).toHaveCount(0);
    expect(await firstColumn(page)).toEqual(["Ada", "Grace", "Linus"]);

    await name.hover();
    await page.mouse.move(grip!.x + grip!.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(role!.x + role!.width / 2 + 8, y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => firstColumn(page)).toEqual(["Engineer", "Admiral", "Maintainer"]);
  });
});

/** Presses a finger at a point, moves it through `path`, and lifts it, as real touch input through the DevTools protocol. */
async function touchDrag(
  session: CDPSession,
  from: { x: number; y: number },
  path: readonly { x: number; y: number }[],
  restMs = 0,
) {
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  if (restMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, restMs));
  }
  for (const point of path) {
    // oxlint-disable-next-line no-await-in-loop -- a finger moves through the points one after another
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

async function centerOf(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

async function tap(page: Page, locator: Locator) {
  const { x, y } = await centerOf(locator);
  await page.touchscreen.tap(x, y);
}

test.describe("CSV table on a touch screen", () => {
  // A tablet, wide enough that the explorer sits beside the table rather than over it.
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true });

  test("makes a tapped cell active and edits it on a second tap", async ({ page }) => {
    await openTable(page);
    const grace = page.getByRole("gridcell", { name: "Grace" });

    await tap(page, grace);
    await expect(grace).toHaveAttribute("data-active");
    // Apart, so the two taps are not a double tap.
    await page.waitForTimeout(600);
    await tap(page, grace);
    await expect(page.getByRole("grid").getByRole("textbox", { name: "Name · 2" })).toBeFocused();
  });

  test("opens the right-click menu once on a long press", async ({ page }) => {
    await openTable(page);
    const session = await page.context().newCDPSession(page);
    const linus = page.getByRole("gridcell", { name: "Linus" });

    await touchDrag(session, await centerOf(linus), [], 900);

    await expect(page.getByRole("menu")).toHaveCount(1);
    await expect(page.getByRole("menuitem", { name: "Insert Row Above" })).toBeVisible();
    await expect(linus).toHaveAttribute("data-active");
  });

  test("extends the selection by dragging the handle at its corner", async ({ page }) => {
    await openTable(page);
    const session = await page.context().newCDPSession(page);
    const ada = page.getByRole("gridcell", { name: "Ada" });
    await tap(page, ada);
    const handle = page.locator('[data-selection-handle="end"]');
    await expect(handle).toBeVisible();

    const from = await centerOf(handle);
    const to = await centerOf(page.getByRole("gridcell", { name: "Maintainer" }));
    const steps = Array.from({ length: 8 }, (_, step) => ({
      x: from.x + ((to.x - from.x) * (step + 1)) / 8,
      y: from.y + ((to.y - from.y) * (step + 1)) / 8,
    }));
    await touchDrag(session, from, steps);

    await expect(page.getByRole("grid").locator('[role=gridcell][aria-selected="true"]')).toHaveCount(6);
    await expect(ada).toHaveAttribute("data-active");
  });
});
