import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import type { UpdaterCapability } from "@vista/app";

/**
 * Checks the release source named in `tauri.conf.json` for a newer, signed version.
 *
 * @returns The desktop updater capability.
 */
/**
 * Reads the manifest's translated summaries, keeping only text by locale.
 *
 * @param value - The manifest's `vista_notes`, as served.
 * @returns The summaries by locale, or undefined when there are none.
 */
export function readNotesByLocale(value: unknown): Record<string, string> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const notes = Object.fromEntries(
    Object.entries(value).flatMap(([locale, text]) =>
      typeof text === "string" && text.trim() !== "" ? [[locale, text.trim()]] : [],
    ),
  );
  return Object.keys(notes).length > 0 ? notes : undefined;
}

/**
 * Reads the day a release was published from the manifest's `pub_date`, which the release writes as an
 * ISO 8601 time.
 *
 * @param value - The manifest's `pub_date`, as served.
 * @returns The day, as `YYYY-MM-DD`, or undefined when there is no date it can read.
 */
export function readReleaseDate(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const day = /^(\d{4}-\d{2}-\d{2})T/.exec(value)?.[1];
  // A day that does not exist, such as month 13, reads back as another day or not at all.
  const time = Date.parse(value);
  return day !== undefined && !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) ? day : undefined;
}

export function createNativeUpdaterAdapter(): UpdaterCapability {
  return {
    async check() {
      const update = await check();
      if (!update) {
        return null;
      }
      return {
        version: update.version,
        // The manifest's `notes`, which the release writes from the version's changelog entry.
        notes: update.body?.trim() || undefined,
        // The manifest's `vista_notes`, which the release writes from the translated entries. The updater
        // does not know the field, so it is read from the manifest as served.
        notesByLocale: readNotesByLocale(update.rawJson.vista_notes),
        // Read as served, like `vista_notes`, rather than from the updater's own date, whose format the
        // updater sets.
        date: readReleaseDate(update.rawJson.pub_date),
        async install() {
          // The signature is verified against the public key in `tauri.conf.json` before anything installs.
          await update.downloadAndInstall();
          // On Windows the installer has already ended the app; on Linux the new AppImage needs a restart.
          await relaunch();
        },
      };
    },
  };
}
