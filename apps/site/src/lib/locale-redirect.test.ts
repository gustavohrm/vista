import { describe, expect, it } from "vitest";

import { localeScriptSource, redirectPages } from "./locale-redirect";

const source = localeScriptSource(redirectPages(["search"], ["0.0.4"]));

/**
 * Runs the script on a page, with the browser's globals stood in for.
 *
 * @param path - The page's path.
 * @param storage - What `localStorage` holds, changed by the script.
 * @param referrer - `document.referrer`.
 * @returns Where the script sent the visitor, if anywhere.
 */
function visit(path: string, storage: Map<string, string>, referrer = ""): string | undefined {
  let target: string | undefined;
  const location = {
    pathname: path,
    origin: "https://vista.coden.dev",
    search: "",
    hash: "",
    replace: (url: string) => (target = url),
  };
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  };
  const navigator = { languages: ["pt-BR"], language: "pt-BR" };
  new Function("location", "document", "localStorage", "navigator", source)(
    location,
    { referrer },
    localStorage,
    navigator,
  );
  return target;
}

describe("localeScriptSource", () => {
  it("saves the language of the page read under the site's key", () => {
    const storage = new Map<string, string>();
    visit("/es/docs/search/", storage);

    expect(storage.get("vista-site-locale")).toBe('{"locale":"es"}');
  });

  it("sends an English page to the language read last, over the browser's", () => {
    const storage = new Map<string, string>();
    visit("/es/docs/", storage);

    expect(visit("/docs/changelog/", storage)).toBe("/es/docs/changelog/");
  });

  it("keeps English once it is picked from a page on the site", () => {
    const storage = new Map<string, string>();
    visit("/es/", storage);
    visit("/", storage, "https://vista.coden.dev/es/");

    expect(visit("/download/", storage)).toBeUndefined();
  });
});
