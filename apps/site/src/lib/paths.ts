import { DEFAULT_LOCALE, SITE_LOCALES, type SiteLocale } from "../i18n/locales";

/**
 * The `getStaticPaths()` entries of a page that exists in every language, under a `[...locale]` folder:
 * English at the root, each other language under its prefix.
 *
 * @returns One entry per language, with the language as a prop.
 */
export function localePaths(): { params: { locale: string | undefined }; props: { locale: SiteLocale } }[] {
  return SITE_LOCALES.map((locale) => ({
    params: { locale: locale === DEFAULT_LOCALE ? undefined : locale },
    props: { locale },
  }));
}
