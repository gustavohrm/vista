// The app's screenshots on the site, in each of its languages: the demo folder from `apps/site/src/lib/demo.ts`
// opened in the dark Daylight theme, saved as WebP in `apps/site/src/assets/screenshots/{locale}/`. Retake them
// with `pnpm --filter=@vista/web screenshots` after a change to the demo folder or to what the shots show.
// Every step here waits on the one before it: files are written parent first, and each click opens what the next uses.
/* oxlint-disable eslint/no-await-in-loop */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "@playwright/test";

import en from "../../../../packages/app/src/i18n/en";
import es from "../../../../packages/app/src/i18n/es.json" with { type: "json" };
import ptBR from "../../../../packages/app/src/i18n/pt-BR.json" with { type: "json" };
import { DEMO_FOLDERS, type DemoFolder } from "../../../site/src/lib/demo";

const DICTIONARIES = { en, "pt-BR": ptBR as typeof en, es: es as typeof en };

/** Two more folders, each opened as a workspace of its own, so the switcher lists several. */
const OTHER_FOLDERS: Readonly<Record<keyof typeof DICTIONARIES, readonly DemoFolder[]>> = {
  en: [otherFolder("family"), otherFolder("website")],
  "pt-BR": [otherFolder("familia"), otherFolder("site")],
  es: [otherFolder("familia"), otherFolder("sitio-web")],
};

function otherFolder(name: string): DemoFolder {
  return { name, files: { "README.md": `# ${name}\n` }, note: "README.md", table: "", query: "" };
}

const OUT = (locale: string) =>
  fileURLToPath(new URL(`../../../site/src/assets/screenshots/${locale}/`, import.meta.url));

/**
 * Saves the shot as WebP, converted by the browser itself, so the script needs no image library.
 */
async function save(page: Page, png: Buffer, locale: string, name: string) {
  const webp = await page.evaluate(async (base64) => {
    // Decoded here rather than fetched as a `data:` URL, which the app's content security policy blocks.
    const png = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([png], { type: "image/png" }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary);
  }, png.toString("base64"));
  mkdirSync(OUT(locale), { recursive: true });
  writeFileSync(`${OUT(locale)}${name}.webp`, Buffer.from(webp, "base64"));
}

/** Holds still for the shot: the pointer out of the way and any transition finished. */
async function settle(page: Page) {
  await page.mouse.move(1279, 400);
  await page.waitForTimeout(400);
}

for (const locale of ["en", "pt-BR", "es"] as const) {
  test(`screenshots in ${locale}`, async ({ browser }) => {
    const t = DICTIONARIES[locale];
    const demo = DEMO_FOLDERS[locale];
    const context = await browser.newContext({
      locale,
      colorScheme: "dark",
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    // Each call to the folder picker returns the next folder, written into the origin's private file system.
    await page.addInitScript(
      (folders) => {
        let next = 0;
        const picker = async () => {
          const folder = folders[next++ % folders.length]!;
          const root = await navigator.storage.getDirectory();
          await root.removeEntry(folder.name, { recursive: true }).catch(() => undefined);
          const directory = await root.getDirectoryHandle(folder.name, { create: true });
          for (const [path, text] of Object.entries(folder.files)) {
            const parts = path.split("/");
            let parent = directory;
            for (const part of parts.slice(0, -1)) {
              parent = await parent.getDirectoryHandle(part, { create: true });
            }
            const writable = await (await parent.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
            await writable.write(text);
            await writable.close();
          }
          return directory;
        };
        Object.defineProperty(window, "showDirectoryPicker", { value: picker, configurable: true });
      },
      [...OTHER_FOLDERS[locale], demo],
    );

    await page.goto("/app/");
    await page.getByRole("main").getByRole("button", { name: t.startScreen.openFolder }).click();
    for (const previous of [OTHER_FOLDERS[locale][0]!, OTHER_FOLDERS[locale][1]!]) {
      await page.getByRole("banner").getByRole("button", { name: previous.name, exact: true }).click();
      await page.getByRole("option", { name: t.workspaceSwitcher.openFolder }).click();
    }
    const explorer = page.getByRole("navigation", { name: t.sidebar.label });
    await expect(page.getByRole("banner").getByRole("button", { name: demo.name, exact: true })).toBeVisible();

    // The note, beside the explorer.
    const [folder, file] = demo.note.split("/");
    await explorer.getByText(folder!, { exact: true }).click();
    await explorer.getByText(file!, { exact: true }).click();
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
    await settle(page);
    await save(page, await page.screenshot(), locale, "workspace");
    await save(page, await page.getByRole("main").screenshot(), locale, "document");

    // Search, beside the note.
    await page.keyboard.press("Control+Shift+F");
    await page.keyboard.type(demo.query);
    await expect(page.locator("mark").first()).toBeVisible();
    await page.waitForTimeout(600);
    await settle(page);
    await save(page, await page.screenshot(), locale, "search");

    // The table, back in the explorer.
    await page.getByRole("button", { name: t.common.explorer, exact: true }).first().click();
    await explorer.getByText(demo.table, { exact: true }).click();
    await expect(page.getByRole("main").getByRole("grid").or(page.getByRole("main").getByRole("table"))).toBeVisible();
    await settle(page);
    await save(page, await page.screenshot(), locale, "table");

    // The workspace switcher, open.
    await page.getByRole("banner").getByRole("button", { name: demo.name, exact: true }).click();
    await expect(page.getByRole("option", { name: t.workspaceSwitcher.openFolder })).toBeVisible();
    await settle(page);
    await save(page, await page.screenshot(), locale, "workspaces");
    await page.keyboard.press("Escape");

    // Settings, on Appearance.
    await page.keyboard.press("Control+,");
    await page.getByRole("button", { name: t.settings.sections.appearance, exact: true }).click();
    await expect(page.getByRole("heading", { name: t.settings.appearance.title })).toBeVisible();
    await settle(page);
    await save(page, await page.screenshot(), locale, "settings");

    await context.close();
  });
}
