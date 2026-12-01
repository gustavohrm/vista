// Screenshots of the app, taken in each language by `pnpm --filter=@vista/web screenshots` and kept in
// `src/assets/screenshots/{locale}/`. A language without its own copy of a shot shows the English one.
import { DEFAULT_LOCALE, type SiteLocale } from "../i18n/locales";

const SHOTS = import.meta.glob<ImageMetadata>("../assets/screenshots/*/*.webp", { eager: true, import: "default" });

/** The shots the screenshot script takes. */
export type ShotName = "workspace" | "document" | "table" | "search" | "workspaces" | "settings";

/**
 * A screenshot in a language, or in English when the language has none.
 *
 * @param name - The shot.
 * @param locale - The page's language.
 * @returns The image's address and size, or undefined when no copy exists.
 */
export function screenshot(name: ShotName, locale: SiteLocale): ImageMetadata | undefined {
  return (
    SHOTS[`../assets/screenshots/${locale}/${name}.webp`] ??
    SHOTS[`../assets/screenshots/${DEFAULT_LOCALE}/${name}.webp`]
  );
}
