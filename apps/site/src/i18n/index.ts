import en, { type SiteMessages } from "./en";
import es from "./es";
import { DEFAULT_LOCALE, type SiteLocale } from "./locales";
import ptBR from "./pt-br";

const MESSAGES: Readonly<Record<SiteLocale, SiteMessages>> = { en, "pt-BR": ptBR, es };

/**
 * The site's text in a language.
 *
 * @param locale - The page's language.
 * @returns Its messages.
 */
export function messagesFor(locale: SiteLocale = DEFAULT_LOCALE): SiteMessages {
  return MESSAGES[locale];
}

/**
 * Fills a message's `{name}` placeholders.
 *
 * @param message - The message, such as `Version {version}`.
 * @param values - The value of each placeholder.
 * @returns The message with each placeholder replaced; one without a value stays as written.
 */
export function fill(message: string, values: Readonly<Record<string, string>>): string {
  return message.replaceAll(/\{(\w+)\}/g, (placeholder, name: string) => values[name] ?? placeholder);
}

/**
 * Writes a release date the way the language writes dates, as the app does: `November 25, 2026`, or
 * `25 de novembro de 2026`.
 *
 * @param date - The day, as `YYYY-MM-DD`.
 * @param locale - The page's language.
 * @returns The date in words, read in UTC so the day never shifts with the build machine's time zone.
 */
export function formatDate(date: string, locale: SiteLocale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}
