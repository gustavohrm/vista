import { expect, test } from "./test";

test("the landing page's Open Vista link opens the app", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  expect(response?.headers()["referrer-policy"]).toBe("same-origin");
  await page.getByRole("link", { name: "Open Vista" }).click();

  await expect(page).toHaveURL("/app/");
  await expect(page.getByRole("main").getByRole("button", { name: "Open Folder" })).toBeVisible();
});

test("the app's address without its trailing slash opens the app", async ({ page }) => {
  await page.goto("/app");

  await expect(page).toHaveURL("/app/");
  await expect(page.getByRole("main").getByRole("button", { name: "Open Folder" })).toBeVisible();
});

test.describe("an address with nothing at it", () => {
  // An old app link, a mistyped one, and an address under the app all get the same 404 page.
  for (const path of ["/workspace/example", "/no-such-page", "/app/workspace/example"]) {
    test(`gets the 404 page at ${path}`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.status()).toBe(404);
      expect(response?.headers()["content-security-policy"]).toContain("script-src 'self'");
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
      await page.getByRole("link", { name: "Open Vista" }).click();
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
