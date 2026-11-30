import { CHANGELOG_TRANSLATIONS } from "../../../../packages/app/src/domain/changelog";

/**
 * The site's languages, English first as the default: the app's interface languages, which are also the
 * languages each changelog entry is translated into (docs/specs/site.md, "Building the site").
 */
export const SITE_LOCALES = ["en", ...CHANGELOG_TRANSLATIONS] as const;

/** One of the site's languages. */
export type SiteLocale = (typeof SITE_LOCALES)[number];

/** The language whose pages sit at the root, unprefixed. */
export const DEFAULT_LOCALE: SiteLocale = "en";

/** Each language in its own name, as the language menu lists it, matching the app's Language setting. */
export const LOCALE_NAMES: Readonly<Record<SiteLocale, string>> = {
  en: "English",
  "pt-BR": "Português (Brasil)",
  es: "Español",
};

/**
 * The `localStorage` key under which the site saves the language of the last page read, apart from the app's
 * `vista-locale`, so reading a docs page never changes the app's language (docs/specs/site.md).
 */
export const SITE_LOCALE_STORAGE_KEY = "vista-site-locale";
