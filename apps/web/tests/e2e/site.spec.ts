import es from "../../../site/src/i18n/es";
import ptBR from "../../../site/src/i18n/pt-br";
import { expect, test, type Page } from "./test";

/** The page's own "Open Vista" link, not the header's. */
const openVista = (page: Page) => page.getByRole("main").getByRole("link", { name: "Open Vista" }).first();

test("the landing page's Open Vista link opens the app", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  expect(response?.headers()["referrer-policy"]).toBe("same-origin");
  await openVista(page).click();

  await expect(page).toHaveURL("/app/");
  await expect(page.getByRole("main").getByRole("button", { name: "Open Folder" })).toBeVisible();
});

test("the app's address without its trailing slash opens the app", async ({ page }) => {
  await page.goto("/app");

  await expect(page).toHaveURL("/app/");
  await expect(page.getByRole("main").getByRole("button", { name: "Open Folder" })).toBeVisible();
});

test("an address under the app with no file opens the app", async ({ page }) => {
  // The app has no routes, so its Worker answers any such address with the app (docs/specs/site.md).
  const response = await page.goto("/app/workspace/example");

  expect(response?.status()).toBe(200);
  expect(response?.headers()["content-security-policy"]).toContain("script-src 'self'");
  await expect(page).toHaveURL("/app/workspace/example");
  await expect(page.getByRole("main").getByRole("button", { name: "Open Folder" })).toBeVisible();
});

test.describe("an address with nothing at it", () => {
  // An old app link and a mistyped one get the same 404 page.
  for (const path of ["/workspace/example", "/no-such-page"]) {
    test(`gets the 404 page at ${path}`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.status()).toBe(404);
      expect(response?.headers()["content-security-policy"]).toContain("script-src 'self'");
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
      await openVista(page).click();
      await expect(page).toHaveURL("/app/");
    });
  }
});

test("the manifest keeps installs' identity and opens the app", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();

  expect(manifest).toMatchObject({ id: "/", start_url: "/app/", scope: "/app/" });
  // Icons are relative to the manifest, so they resolve at the root here and under `/app/` in development.
  const paths = (manifest.icons as { src: string }[]).map(
    (icon) => new URL(icon.src, "http://site/manifest.webmanifest").pathname,
  );
  const statuses = await Promise.all(paths.map(async (path) => (await request.get(path)).status()));
  expect(statuses).toEqual(paths.map(() => 200));
});

test("in an installed app's window, the landing page sends it to the app", async ({ page }) => {
  // Chromium can't open a page as an installed app, so the window's display mode is reported as one.
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query === "(display-mode: standalone)" ? ({ matches: true, media: query } as MediaQueryList) : matchMedia(query);
  });
  await page.goto("/");

  await expect(page).toHaveURL("/app/");
  await expect(page.getByRole("main").getByRole("button", { name: "Open Folder" })).toBeVisible();
});

test.describe("the site's pages", () => {
  test("the download page links each installer and the release's notes", async ({ page }) => {
    const response = await page.goto("/download/");

    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Download Vista" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download for Windows" })).toHaveAttribute("href", "/download/windows");
    await Promise.all(
      [
        ["AppImage", "/download/linux"],
        [".deb", "/download/deb"],
        [".rpm", "/download/rpm"],
      ].map(([name, href]) => expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", href!)),
    );
    await page.getByRole("link", { name: "What's new" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Vista \d+\.\d+\.\d+$/ })).toBeVisible();
  });

  test("a guide is in its language, with its sections listed", async ({ page }) => {
    await page.goto("/pt-BR/docs/search/");

    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pesquisar no espaço de trabalho");
    await expect(page.getByRole("navigation", { name: ptBR.docs.onThisPage })).toBeVisible();
  });

  test("a release's page is in its language, and says so when its notes are not", async ({ page }) => {
    await page.goto("/es/docs/changelog/0.0.3/");
    await expect(page.getByRole("heading", { level: 1, name: "Vista 0.0.3" })).toBeVisible();
    await expect(page.getByText(es.changelog.untranslated)).toHaveCount(0);

    await page.goto("/es/docs/changelog/0.0.1/");
    await expect(page.getByText(es.changelog.untranslated)).toBeVisible();
  });

  for (const [prefix, heading] of [
    ["/pt-BR", ptBR.notFound.heading],
    ["/es", es.notFound.heading],
  ]) {
    test(`a missing address under ${prefix}/ gets the 404 page in its language`, async ({ page }) => {
      const response = await page.goto(`${prefix}/no-such-page`);

      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    });
  }
});

test.describe("the language redirect", () => {
  test.describe("in a browser set to Portuguese", () => {
    test.use({ locale: "pt-BR" });

    test("sends an English page to the same page in Portuguese, with its query and fragment", async ({ page }) => {
      await page.goto("/docs/search/?from=link#write-a-query");

      await expect(page).toHaveURL("/pt-BR/docs/search/?from=link#write-a-query");
    });

    test("never moves a page that is already in a language", async ({ page }) => {
      await page.goto("/es/");

      await expect(page).toHaveURL("/es/");
    });

    test("follows a language saved on an earlier visit over the browser's", async ({ page }) => {
      await page.goto("/es/docs/");
      // Arriving from elsewhere: no referrer, as from a bookmark.
      await page.goto("/");

      await expect(page).toHaveURL("/es/");
    });

    test("keeps English once it is picked from the language menu", async ({ page }) => {
      await page.goto("/pt-BR/");
      await page.locator("summary", { hasText: "Português (Brasil)" }).click();
      await page.getByRole("link", { name: "English" }).click();

      await expect(page).toHaveURL("/");
      await expect(page.getByRole("heading", { level: 1, name: "Your files are the view." })).toBeVisible();
    });

    test("keeps English once it is picked, even where storage is blocked", async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(window, "localStorage", {
          get() {
            throw new DOMException("Blocked", "SecurityError");
          },
        });
      });
      await page.goto("/pt-BR/");
      await page.locator("summary", { hasText: "Português (Brasil)" }).click();
      await page.getByRole("link", { name: "English" }).click();

      await expect(page).toHaveURL("/");
    });
  });

  test.describe("in a browser set to a language the site does not have", () => {
    test.use({ locale: "de-DE" });

    test("stays on the English page", async ({ page }) => {
      await page.goto("/download/");
      await page.waitForLoadState("load");

      await expect(page).toHaveURL("/download/");
    });
  });
});
