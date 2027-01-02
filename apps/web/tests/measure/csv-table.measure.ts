import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

// How long the CSV table takes to open a file of short values, from the click on the file to its first rows
// drawn, how smoothly it scrolls, and how long an edit takes to show, for each size the CSV table spec weighs for `MAX_TABLE_CELLS`
// (`packages/app/src/domain/csv.ts`). A size above the current limit opens in the raw view and is skipped, so
// measuring it takes the limit raised first.
//
//   pnpm --filter=@vista/web measure
//
// Each size opens three times, each in a new page, and reports the median.

const COLUMNS = 10;
const SIZES = [100_000, 250_000, 500_000, 1_000_000];
const RUNS = 3;
const SCROLL_MS = 2000;

const folder = mkdtempSync(path.join(tmpdir(), "vista-measure-"));
const vault = path.join(folder, "tables");
mkdirSync(vault);
for (const cells of SIZES) {
  // Short values, as a table of codes and amounts has: a letter and up to six digits.
  const rows = Array.from({ length: cells / COLUMNS }, (_, row) =>
    Array.from({ length: COLUMNS }, (_, column) => `${String.fromCharCode(97 + column)}${row}`).join(","),
  );
  writeFileSync(path.join(vault, `cells-${cells}.csv`), `${rows.join("\n")}\n`);
}
test.afterAll(() => rmSync(folder, { recursive: true, force: true }));

async function openFolder(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: undefined, configurable: true });
  });
  await page.goto("/app/");
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("main").getByRole("button", { name: "Open Folder" }).click();
  await (await fileChooserPromise).setFiles(vault);
}

/** Milliseconds from the click on the file to the frame that first shows its table's cells. */
async function timeOpen(page: Page, name: string): Promise<number> {
  const file = page.getByRole("navigation", { name: "File Explorer" }).getByRole("button", { name });
  await file.waitFor();
  await page.evaluate(() => {
    const record = window as unknown as { openedIn?: number };
    document.addEventListener(
      "pointerdown",
      () => {
        const clicked = performance.now();
        const observer = new MutationObserver(() => {
          if (document.querySelector("[role=gridcell]")) {
            observer.disconnect();
            // The frame after the one the cells are committed in is the first that shows them.
            requestAnimationFrame(() => setTimeout(() => (record.openedIn = performance.now() - clicked)));
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
      },
      { capture: true, once: true },
    );
  });
  await file.click();
  const raw = page.getByRole("textbox", { name: new RegExp(`Raw text content of ${name}`) });
  await expect(page.getByRole("grid").or(raw)).toBeVisible({ timeout: 60_000 });
  test.skip(await raw.isVisible(), "The file opens in the raw view: it is above MAX_TABLE_CELLS.");
  const openedIn = await page.waitForFunction(() => (window as unknown as { openedIn?: number }).openedIn);
  return (await openedIn.jsonValue()) as number;
}

/** Scrolls the table down and right at a steady speed and reports the frames per second it drew. */
function timeScroll(page: Page): Promise<{ fps: number; longestFrame: number }> {
  return page.evaluate(
    (duration) =>
      new Promise((resolve) => {
        const scroller = document.querySelector("[role=grid]")!.closest<HTMLElement>(".overflow-auto")!;
        const frames: number[] = [];
        const started = performance.now();
        const step = (now: number) => {
          frames.push(now);
          scroller.scrollTop += 120;
          scroller.scrollLeft += 6;
          if (now - started < duration) {
            requestAnimationFrame(step);
          } else {
            const gaps = frames.slice(1).map((frame, index) => frame - frames[index]!);
            resolve({ fps: (frames.length - 1) / ((now - frames[0]!) / 1000), longestFrame: Math.max(...gaps) });
          }
        };
        requestAnimationFrame(step);
      }),
    SCROLL_MS,
  );
}

/** Milliseconds from the Enter that ends an edit of the first row's first cell to the frame after the app is done with it. */
async function timeEdit(page: Page, value: string): Promise<number> {
  const cell = page.getByRole("gridcell").first();
  await cell.click();
  await page.keyboard.type(value);
  await page.evaluate(() => {
    const record = window as unknown as { editedIn?: number };
    delete record.editedIn;
    document.addEventListener(
      "keydown",
      () => {
        const pressed = performance.now();
        requestAnimationFrame(() => setTimeout(() => (record.editedIn = performance.now() - pressed)));
      },
      { capture: true, once: true },
    );
  });
  await page.keyboard.press("Enter");
  const editedIn = await page.waitForFunction(() => (window as unknown as { editedIn?: number }).editedIn);
  await expect(cell).toHaveText(value);
  return (await editedIn.jsonValue()) as number;
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;

for (const cells of SIZES) {
  test(`opens, scrolls, and edits ${cells.toLocaleString("en-US")} cells`, async ({ browser }) => {
    const opens: number[] = [];
    const scrolls: { fps: number; longestFrame: number }[] = [];
    const edits: number[] = [];
    // One run at a time, so no run takes the machine from another.
    for (let run = 0; run < RUNS; run++) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- the runs must not overlap
      const page = await browser.newPage();
      // oxlint-disable-next-line eslint/no-await-in-loop -- the runs must not overlap
      await openFolder(page);
      // oxlint-disable-next-line eslint/no-await-in-loop -- the runs must not overlap
      opens.push(await timeOpen(page, `cells-${cells}.csv`));
      // oxlint-disable-next-line eslint/no-await-in-loop -- the runs must not overlap
      edits.push(await timeEdit(page, `edit${run}`));
      // oxlint-disable-next-line eslint/no-await-in-loop -- the runs must not overlap
      scrolls.push(await timeScroll(page));
      // oxlint-disable-next-line eslint/no-await-in-loop -- the runs must not overlap
      await page.close();
    }
    const report = {
      cells,
      openMs: Math.round(median(opens)),
      opens: opens.map(Math.round),
      editMs: Math.round(median(edits)),
      edits: edits.map(Math.round),
      fps: Math.round(median(scrolls.map((scroll) => scroll.fps))),
      longestFrameMs: Math.round(median(scrolls.map((scroll) => scroll.longestFrame))),
    };
    process.stdout.write(`${JSON.stringify(report)}\n`);
    test.info().annotations.push({ type: "measure", description: JSON.stringify(report) });
  });
}
