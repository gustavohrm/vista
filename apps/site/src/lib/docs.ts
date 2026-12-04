import { existsSync } from "node:fs";
import { join } from "node:path";

import { getCollection, type CollectionEntry } from "astro:content";
import root from "virtual:vista/docs-root";

import { DEFAULT_LOCALE, type SiteLocale } from "../i18n/locales";
import { FEATURE_DOC_FOLDERS, splitDocId } from "./docs-sources";

/** The collections of docs pages: the site's guides and each folder of feature docs. */
type DocsCollection = "guides" | "appDocs" | "nativeDocs" | "webDocs";

/** A docs page's source, from any of its collections. */
export type DocEntry = CollectionEntry<DocsCollection>;

/** A docs page, a guide or a feature doc, as a page in one language shows it. */
export interface Doc {
  /** What follows `/docs/` in its path, the same in every language, such as `search`. */
  slug: string;
  /** The page in the page's language, or in English when it has no translation. */
  entry: DocEntry;
  /** Whether the page is in the page's language. */
  translated: boolean;
}

/**
 * Every docs page's source, guides and feature docs.
 *
 * @returns The entries, each in every language it is written in.
 */
async function docEntries(): Promise<DocEntry[]> {
  const [app, native, web] = FEATURE_DOC_FOLDERS;
  // A folder that doesn't exist has an empty collection, which Astro warns about on every read.
  const read = (folder: string, collection: () => Promise<DocEntry[]>) =>
    existsSync(join(root, folder)) ? collection() : [];
  const collections = await Promise.all([
    getCollection("guides"),
    read(app, () => getCollection("appDocs")),
    read(native, () => getCollection("nativeDocs")),
    read(web, () => getCollection("webDocs")),
  ]);
  return collections.flat();
}

/**
 * Every docs page, in its order, in a language; a page with no translation is shown in English.
 *
 * @param locale - The page's language.
 * @returns The pages.
 */
export async function docsIn(locale: SiteLocale): Promise<Doc[]> {
  const bySlug = new Map<string, Partial<Record<string, DocEntry>>>();
  for (const entry of await docEntries()) {
    const { locale: language, address } = splitDocId(entry.id);
    bySlug.set(address, { ...bySlug.get(address), [language]: entry });
  }
  return [...bySlug.entries()]
    .flatMap(([slug, versions]) => {
      const entry = versions[locale] ?? versions[DEFAULT_LOCALE];
      return entry === undefined ? [] : [{ slug, entry, translated: entry === versions[locale] }];
    })
    .toSorted((a, b) => a.entry.data.order - b.entry.data.order);
}
