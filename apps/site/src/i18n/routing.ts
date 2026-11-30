import { createLocaleRouting } from "@codenhub/i18n/routing";

import { DEFAULT_LOCALE, SITE_LOCALES, type SiteLocale } from "./locales";

/**
 * English pages at the root and the others under their prefix, such as `/docs/` and `/pt-BR/docs/`, each
 * ending in a slash, as the static host serves a folder's `index.html`.
 */
export const routing = createLocaleRouting({
  locales: SITE_LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "except-default",
  trailingSlash: "always",
});

/**
 * The address of a page in a language.
 *
 * @param path - The page's English path, such as `/docs/search/`.
 * @param locale - The language.
 * @returns The page's path in that language, such as `/pt-BR/docs/search/`.
 */
export function localizePath(path: string, locale: SiteLocale): string {
  return routing.localize(path, locale);
}
