import { getCollection, type CollectionEntry } from "astro:content";

import { DEFAULT_LOCALE, type SiteLocale } from "../i18n/locales";

/** A guide as a page in one language shows it. */
export interface Guide {
  /** The guide's file name without `.md`, the last part of its address, the same in every language. */
  slug: string;
  /** The guide in the page's language, or in English when it has no translation. */
  entry: CollectionEntry<"guides">;
  /** Whether the guide is in the page's language. */
  translated: boolean;
}

/**
 * Every guide, in its order, in a language; a guide with no translation is shown in English.
 *
 * @param locale - The page's language.
 * @returns The guides.
 */
export async function guidesIn(locale: SiteLocale): Promise<Guide[]> {
  const entries = await getCollection("guides");
  const bySlug = new Map<string, Partial<Record<string, CollectionEntry<"guides">>>>();
  for (const entry of entries) {
    const [language = "", slug = ""] = entry.id.split("/");
    bySlug.set(slug, { ...bySlug.get(slug), [language]: entry });
  }
  return [...bySlug.entries()]
    .flatMap(([slug, versions]) => {
      const entry = versions[locale] ?? versions[DEFAULT_LOCALE];
      return entry === undefined ? [] : [{ slug, entry, translated: entry === versions[locale] }];
    })
    .toSorted((a, b) => a.entry.data.order - b.entry.data.order);
}
