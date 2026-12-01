import { CHANGELOG, changelogEntryFor } from "../../../../packages/app/src/changelog";
// The changelog pages stay in `docs/changelog/`, their source of truth, and are read with the app's own reader,
// the one the release check shares, so the site shows what the check accepts (docs/specs/site.md).
import type { ChangelogEntry } from "../../../../packages/app/src/domain/changelog";
import type { SiteLocale } from "../i18n/locales";

/** A release's entry as a page in one language shows it. */
export interface Release {
  /** The entry in the page's language, or in English when it has no translation. */
  entry: ChangelogEntry;
  /** Whether the entry is in the page's language. English is always. */
  translated: boolean;
}

/** Every published version, newest first, as `docs/changelog/index.md` lists them. */
export const VERSIONS: readonly string[] = CHANGELOG.map((entry) => entry.version);

/**
 * A published version's entry, in a language when it is translated into it.
 *
 * @param version - The version, such as `0.0.3`.
 * @param locale - The page's language.
 * @returns The release, or undefined when the changelog publishes no such version.
 */
export function releaseFor(version: string, locale: SiteLocale): Release | undefined {
  const english = CHANGELOG.find((entry) => entry.version === version);
  if (english === undefined) {
    return undefined;
  }
  const entry = changelogEntryFor(version, locale) ?? english;
  return { entry, translated: locale === "en" || entry !== english };
}

/**
 * Every published release, newest first, in a language.
 *
 * @param locale - The page's language.
 * @returns The releases.
 */
export function releasesIn(locale: SiteLocale): Release[] {
  return VERSIONS.flatMap((version) => releaseFor(version, locale) ?? []);
}
