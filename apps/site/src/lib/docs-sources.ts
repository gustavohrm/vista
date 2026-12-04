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

/** A docs page's source file, as the checks below see it. */
export interface DocSource {
  /** The folder it comes from, such as `packages/app/docs`. */
  folder: string;
  /** Its id, such as `pt-BR/search`. */
  id: string;
  /** Its Markdown. */
  body?: string | undefined;
}

/**
 * Finds the addresses more than one folder claims, in any language, and those of the changelog's pages, which
 * the site builds from `docs/changelog/`. Two sources for one address fail the build.
 *
 * @param sources - Every guide and feature doc.
 * @returns One message per clash; empty when there is none.
 */
export function findAddressClashes(sources: readonly DocSource[]): string[] {
  const folders = new Map<string, Set<string>>();
  for (const { folder, id } of sources) {
    const { address } = splitDocId(id);
    folders.set(address, (folders.get(address) ?? new Set()).add(folder));
  }
  return [...folders.entries()].flatMap(([address, claims]) => {
    const all = [...claims];
    if (address === "changelog" || address.startsWith("changelog/")) {
      all.push("docs/changelog");
    }
    return all.length > 1 ? [`/docs/${address}/ has more than one source: ${all.join(", ")}.`] : [];
  });
}

// A link into the docs, inline or as a reference definition, in any language: what follows `/docs/` up to
// the query, the fragment, or the end of the link.
const LOCALE_PREFIX = `(?:/(?:${SITE_LOCALES.filter((locale) => locale !== DEFAULT_LOCALE).join("|")}))?`;
const DOCS_LINK = new RegExp(String.raw`(?:\]\(\s*|^\s*\[[^\]]+\]:\s*)<?${LOCALE_PREFIX}/docs(?:/([^)\s#?>]*))?`, "gm");

/**
 * The docs addresses a page's Markdown links to.
 *
 * @param markdown - The page's Markdown.
 * @returns Each address, without slashes around it, such as `search` or `changelog/0.0.4`; empty for the docs
 *   home.
 */
export function docsLinksIn(markdown: string): string[] {
  return [...markdown.matchAll(DOCS_LINK)].map((match) => (match[1] ?? "").replace(/^\/+|\/+$/g, ""));
}

/**
 * Finds the guides' links to a docs page the site doesn't build, such as a feature doc the released tag
 * doesn't have yet. Such a link fails the build, so a guide for an unreleased feature waits for its release.
 *
 * @param guides - The guides.
 * @param addresses - Every docs page's address: each guide's and feature doc's, `changelog`, and each
 *   `changelog/{version}`.
 * @returns One message per missing page; empty when every link leads somewhere.
 */
export function findMissingDocsLinks(guides: readonly DocSource[], addresses: ReadonlySet<string>): string[] {
  return guides.flatMap(({ id, body = "" }) =>
    [...new Set(docsLinksIn(body))]
      .filter((address) => address !== "" && !addresses.has(address))
      .map((address) => `The guide ${id} links to /docs/${address}/, which the released docs don't have.`),
  );
}
