import { DEFAULT_LOCALE, SITE_LOCALES } from "../i18n/locales";

// Where the docs' sources live and how a file becomes a page, as docs/specs/site.md, "The docs' sources",
// defines. This module reads no file, so the build and its tests share it.

/**
 * The folders that hold feature docs, relative to the repository's root: behaviour on every platform, then
 * behaviour on the desktop app or the web app alone.
 */
export const FEATURE_DOC_FOLDERS = ["packages/app/docs", "apps/native/docs", "apps/web/docs"] as const;

/**
 * A docs file's id, `{locale}/{address}`, from its path inside its `docs/` folder: English at the folder's
 * root, each translation under its locale's folder, so `pt-BR/search.md` is `pt-BR/search`, and `search.md`
 * is `en/search`. The address is what follows `/docs/` in the page's path.
 *
 * @param path - The file's path inside its `docs/` folder, with `/` separators.
 * @returns The id.
 */
export function docIdFor(path: string): string {
  const [first = "", ...rest] = path.replace(/\.md$/, "").split("/");
  const translated = rest.length > 0 && first !== DEFAULT_LOCALE && SITE_LOCALES.some((locale) => locale === first);
  return translated ? `${first}/${rest.join("/")}` : `${DEFAULT_LOCALE}/${[first, ...rest].join("/")}`;
}

/**
 * Splits a docs id into its language and its address.
 *
 * @param id - The id, such as `pt-BR/search`.
 * @returns The language and the address.
 */
export function splitDocId(id: string): { locale: string; address: string } {
  const slash = id.indexOf("/");
  return { locale: id.slice(0, slash), address: id.slice(slash + 1) };
}
