import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import root from "virtual:vista/docs-root";

// The changelog's pages stay in `docs/changelog/`, their source of truth, and are read with the app's own
// parser, the one the release check shares, so the site shows what the check accepts (docs/specs/site.md).
// A build reads them from the released tag, and `astro dev` from the working tree, as `astro.config.ts`
// chooses; they are read on each call, so `astro dev` shows an edited page.
import {
  CHANGELOG_TRANSLATIONS,
  parseChangelogPage,
  readChangelog,
  type ChangelogEntry,
} from "../../../../packages/app/src/domain/changelog";
import type { SiteLocale } from "../i18n/locales";

/** A release's entry as a page in one language shows it. */
export interface Release {
  /** The entry in the page's language, or in English when it has no translation. */
  entry: ChangelogEntry;
  /** Whether the entry is in the page's language. English is always. */
  translated: boolean;
}

const FOLDER = join(root, "docs", "changelog");

/** Every `.md` page in a folder of the changelog, by file name; none when the folder doesn't exist. */
function pagesIn(folder: string): Record<string, string> {
  if (!existsSync(folder)) {
    return {};
  }
  const names = readdirSync(folder).filter((name) => name.endsWith(".md"));
  return Object.fromEntries(names.map((name) => [name, readFileSync(join(folder, name), "utf8")]));
}

/** Every published entry, in English, newest first, as `docs/changelog/index.md` lists them. */
function changelog(): ChangelogEntry[] {
  return readChangelog(pagesIn(FOLDER));
}

/**
 * Every published version, newest first, as `docs/changelog/index.md` lists them.
 *
 * @returns The versions, such as `0.0.4`.
 */
export function publishedVersions(): string[] {
  return changelog().map((entry) => entry.version);
}

/**
 * A published version's entry, in a language when it is translated into it.
 *
 * @param version - The version, such as `0.0.3`.
 * @param locale - The page's language.
 * @returns The release, or undefined when the changelog publishes no such version.
 */
export function releaseFor(version: string, locale: SiteLocale): Release | undefined {
  return releasesFrom(changelog(), locale).find((release) => release.entry.version === version);
}

/**
 * Every published release, newest first, in a language.
 *
 * @param locale - The page's language.
 * @returns The releases.
 */
export function releasesIn(locale: SiteLocale): Release[] {
  return releasesFrom(changelog(), locale);
}

function releasesFrom(entries: readonly ChangelogEntry[], locale: SiteLocale): Release[] {
  const translations = CHANGELOG_TRANSLATIONS.some((translation) => translation === locale)
    ? pagesIn(join(FOLDER, locale))
    : {};
  return entries.map((english) => {
    const text = translations[`${english.version}.md`];
    return text === undefined
      ? { entry: english, translated: locale === "en" }
      : { entry: parseChangelogPage(english.version, text), translated: true };
  });
}
