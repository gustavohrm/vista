// The language redirect (docs/specs/site.md, "The language redirect"), after `@codenhub/i18n`'s guide, "Detect
// the language on a static site", in its `docs/localized-urls.md`. It runs as a file on the site's own origin,
// `/site-locale.js`, because the content security policy allows no inline script; the page that loads it says
// its language, and on an English page, the address of the same page in each other language.
import { DEFAULT_LOCALE, SITE_LOCALE_STORAGE_KEY, SITE_LOCALES } from "../i18n/locales";

/** What the script needs to know, computed at build time. */
export interface RedirectConfig {
  storageKey: string;
  defaultLocale: string;
  locales: readonly string[];
  /** Each locale by its language and likely script, such as `pt-Latn` for `pt-BR`, as `matchLocale()` compares them. */
  languages: Readonly<Record<string, string>>;
}

/**
 * The site's redirect configuration.
 *
 * @returns The storage key, the locales, and the table from a language and script to its locale.
 */
export function redirectConfig(): RedirectConfig {
  const languages: Record<string, string> = {};
  for (const locale of SITE_LOCALES) {
    const likely = new Intl.Locale(locale).maximize();
    languages[`${likely.language === "no" ? "nb" : likely.language}-${likely.script}`] = locale;
  }
  return { storageKey: SITE_LOCALE_STORAGE_KEY, defaultLocale: DEFAULT_LOCALE, locales: SITE_LOCALES, languages };
}

/**
 * Picks the language a visitor reads: a saved site language the site still has, else the first of their
 * preferences, the saved one first, whose language and script the site has. Self-contained, because the
 * script is built from its source.
 *
 * @param config - The redirect configuration.
 * @param saved - The saved language, whatever storage held.
 * @param preferences - The browser's languages, `navigator.languages`.
 * @returns A site locale, or undefined when none matches.
 */
export function chooseLocale(
  config: RedirectConfig,
  saved: unknown,
  preferences: readonly string[],
): string | undefined {
  if (typeof saved === "string" && config.locales.includes(saved)) {
    return saved;
  }
  const candidates = typeof saved === "string" ? [saved, ...preferences] : preferences;
  for (const preference of candidates) {
    let language: string;
    try {
      const tag = new Intl.Locale(preference);
      if (tag.language === "und") {
        continue;
      }
      const likely = tag.maximize();
      language = `${likely.language === "no" ? "nb" : likely.language}-${likely.script}`;
    } catch {
      continue;
    }
    if (Object.hasOwn(config.languages, language)) {
      return config.languages[language];
    }
  }
  return undefined;
}

/**
 * The script's body. On a page in another language it only saves that language. On an English page, a visitor
 * arriving from elsewhere is sent to the same page in their language, keeping the query and fragment; one who
 * followed a link on the site stays, so picking English from a translated page sticks even where storage is
 * blocked. Self-contained, because the script is built from its source.
 *
 * @param config - The redirect configuration.
 * @param choose - `chooseLocale`.
 */
export function runLocaleScript(config: RedirectConfig, choose: typeof chooseLocale): void {
  const script = document.currentScript;
  const locale = script?.dataset.locale;
  let targets: Record<string, string> = {};
  try {
    targets = JSON.parse(script?.dataset.targets ?? "{}");
  } catch {
    // No targets: the page stays.
  }
  const save = () => {
    try {
      localStorage.setItem(config.storageKey, JSON.stringify({ locale }));
    } catch {
      // Storage blocked: the next English page falls back to the browser's languages.
    }
  };
  if (locale !== config.defaultLocale) {
    save();
    return;
  }
  try {
    if (document.referrer !== "" && new URL(document.referrer).origin === location.origin) {
      save();
      return;
    }
  } catch {
    // An unreadable referrer counts as arriving from elsewhere.
  }
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(config.storageKey) ?? "null")?.locale;
  } catch {
    // Storage blocked or unreadable.
  }
  const browser = navigator.languages.length > 0 ? navigator.languages : [navigator.language];
  const target = choose(config, saved, browser);
  if (target !== undefined && Object.hasOwn(targets, target)) {
    location.replace(targets[target] + location.search + location.hash);
    return;
  }
  save();
}

/**
 * The script the site serves at `/site-locale.js`, with its configuration written in.
 *
 * @returns JavaScript source.
 */
export function localeScriptSource(): string {
  // Writes `<` as `<`, so nothing in the configuration can end a script element.
  const config = JSON.stringify(redirectConfig()).replaceAll("<", "\\u003c");
  return `(${runLocaleScript.toString()})(${config}, ${chooseLocale.toString()});\n`;
}
