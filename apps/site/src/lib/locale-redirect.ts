// The language redirect (docs/specs/site.md, "The language redirect"): `@codenhub/i18n`'s script, served as a
// file on the site's own origin, `/site-locale.js`, because the content security policy allows no inline script.
import { createRedirectScript } from "@codenhub/i18n/routing";

import { SITE_LOCALE_STORAGE_KEY } from "../i18n/locales";
import { routing } from "../i18n/routing";

/**
 * Every page that exists in each language, by its English path, given the docs' slugs and the released versions. The script finds the
 * page it runs on here, so a page left out neither redirects nor saves its language; the site's page layout
 * fails the build for a page missing from this list.
 *
 * @param docs - The slugs of the guides and feature docs, such as `search`.
 * @param versions - The released versions, as `publishedVersions()` lists them.
 * @returns The English paths, such as `/docs/search/`.
 */
export function redirectPages(docs: readonly string[], versions: readonly string[]): string[] {
  return [
    "/",
    "/download/",
    "/docs/",
    ...docs.map((slug) => `/docs/${slug}/`),
    "/docs/changelog/",
    ...versions.map((version) => `/docs/changelog/${version}/`),
  ];
}

/**
 * The script the site serves at `/site-locale.js`. It saves the language of every page it runs on, since the
 * site runs no browser binding to save it, under the site's own key.
 *
 * @param pages - Every page, as `redirectPages()` lists them.
 * @returns JavaScript source.
 */
export function localeScriptSource(pages: readonly string[]): string {
  return createRedirectScript(routing, { pages, storageKey: SITE_LOCALE_STORAGE_KEY, persistLocale: true });
}
